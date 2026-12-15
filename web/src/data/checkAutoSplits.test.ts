import { describe, expect, it, vi } from "vitest";
import { calculateBalances } from "../domain/calculateBalances";
import type { LedgerEvent } from "../domain/ledger";
import { MarketDataProviderError, type SecurityIdentifier } from "../domain/marketData";
import { contract, trade, usdFunding } from "../domain/options/testLedger";
import { AUTO_SPLIT_CHECK_INTERVAL_MS, defaultAutoSplitPreferences, type AutoSplitPreferences } from "./autoSplitPreferences";
import { checkAutoSplits, type SplitChartSource } from "./checkAutoSplits";

const nvda: SecurityIdentifier = { symbol: "NVDA", exchange: "NASDAQ", currency: "USD", assetType: "STOCK" };
const now = new Date("2026-12-15T15:00:00Z");
const accountId = "personal-main";

function holding(symbol: string, date: string, quantity: number, priceUsd: number): LedgerEvent[] {
  const cost = quantity * priceUsd;
  return [
    { id: `${symbol}-cny`, occurredAt: date, accountId, type: "CNY_DEPOSIT", amountCny: cost * 7 },
    { id: `${symbol}-fx`, occurredAt: date, accountId, type: "FX_TO_USD", amountCny: cost * 7, amountUsd: cost },
    { id: `${symbol}-buy`, occurredAt: date, accountId, type: "BUY", symbol, quantity, priceUsd, feeUsd: 0 },
  ];
}

function source(splits: { date: string; numerator: number; denominator: number; rawRatio: string }[], closeUsd = 1200): SplitChartSource {
  return {
    getSplits: vi.fn(async () => splits),
    getLatestOnOrBefore: vi.fn(async (_security, date: string) => ({ date, closeUsd })),
  };
}

function check(
  ledger: readonly LedgerEvent[],
  provider: SplitChartSource | undefined,
  preferences: AutoSplitPreferences = defaultAutoSplitPreferences(),
  extras: { force?: boolean; now?: Date; profiles?: { positionSymbol: string; security: SecurityIdentifier }[] } = {},
) {
  return checkAutoSplits({
    ledger,
    profiles: extras.profiles ?? [{ positionSymbol: "NVDA", security: nvda }],
    provider,
    preferences,
    now: extras.now ?? now,
    force: extras.force ?? false,
    accountId,
  });
}

describe("automatic split check", () => {
  it("does not call Yahoo when the switch is off or the bridge is absent", async () => {
    const provider = source([{ date: "2024-06-10", numerator: 10, denominator: 1, rawRatio: "10:1" }]);
    const ledger = holding("NVDA", "2024-06-01", 2, 1200);
    const disabled = await check(ledger, provider, { ...defaultAutoSplitPreferences(), enabled: false });
    expect(disabled.applied).toEqual([]);
    expect(disabled.ledger).toEqual(ledger);
    expect(provider.getSplits).not.toHaveBeenCalled();
    const offline = await check(ledger, undefined);
    expect(offline.applied).toEqual([]);
  });

  it("posts a clean split, then skips the symbol until 12 hours have passed or refresh is forced", async () => {
    const provider = source([{ date: "2024-06-10", numerator: 10, denominator: 1, rawRatio: "10:1" }]);
    const ledger = holding("NVDA", "2024-06-01", 2, 1200);
    const first = await check(ledger, provider);
    expect(first.applied).toHaveLength(1);
    expect(first.applied[0].event.id).toBe("auto-split-NVDA-2024-06-10");
    expect(calculateBalances(first.ledger).positions[0].quantity).toBe(20);
    expect(first.preferences.checkedAt.NVDA).toBe(now.toISOString());
    expect(first.preferences.lastFailure).toBeUndefined();

    const again = await check(first.ledger, provider, first.preferences, { now: new Date(now.getTime() + 60 * 60 * 1000) });
    expect(provider.getSplits).toHaveBeenCalledTimes(1);
    expect(again.applied).toEqual([]);

    const forced = await check(first.ledger, provider, first.preferences, { force: true, now: new Date(now.getTime() + 60 * 60 * 1000) });
    expect(provider.getSplits).toHaveBeenCalledTimes(2);
    expect(forced.applied).toEqual([]);

    const later = await check(first.ledger, provider, first.preferences, { now: new Date(now.getTime() + AUTO_SPLIT_CHECK_INTERVAL_MS) });
    expect(provider.getSplits).toHaveBeenCalledTimes(3);
    expect(later.applied).toEqual([]);
  });

  it("keeps a suspicious ratio and an open option for confirmation instead of posting them", async () => {
    const provider = source([
      { date: "2024-06-10", numerator: 10, denominator: 1, rawRatio: "10:1" },
      { date: "2024-07-01", numerator: 1281, denominator: 1000, rawRatio: "1281:1000" },
    ]);
    const ledger = holding("NVDA", "2024-06-01", 2, 1200);
    const result = await check(ledger, provider);
    expect(result.applied.map((item) => item.event.occurredAt)).toEqual(["2024-06-10"]);
    expect(result.preferences.pendingConfirmations).toEqual([
      expect.objectContaining({ symbol: "NVDA", date: "2024-07-01", rawRatio: "1281:1000", reason: "suspiciousRatio" }),
    ]);

    const call = contract("XYZ", "2026-12-18", 50, "CALL");
    const withOption: LedgerEvent[] = [
      ...usdFunding("2026-01-02", 10_000),
      { id: "xyz-buy", occurredAt: "2026-01-05", accountId: "anon", type: "BUY", symbol: "XYZ", quantity: 100, priceUsd: 40, feeUsd: 0 },
      trade("2026-01-06", "BUY_TO_OPEN", call, 1, 1),
    ];
    const optionSource = source([{ date: "2026-02-01", numerator: 2, denominator: 1, rawRatio: "2:1" }], 40);
    const noticed = await check(withOption, optionSource, defaultAutoSplitPreferences(), {
      profiles: [{ positionSymbol: "XYZ", security: { symbol: "XYZ", exchange: "NYSE", currency: "USD", assetType: "STOCK" } }],
    });
    expect(noticed.applied).toEqual([]);
    expect(noticed.preferences.pendingNotices).toEqual([
      expect.objectContaining({ symbol: "XYZ", reason: "openOptions", date: "2026-02-01" }),
    ]);
  });

  it("writes nothing and records the failure when Yahoo fails, without retrying inside 12 hours", async () => {
    const provider: SplitChartSource = {
      getSplits: vi.fn(async () => {
        throw new MarketDataProviderError("yahoo-finance-daily", "RATE_LIMITED", "slow down");
      }),
      getLatestOnOrBefore: vi.fn(async () => undefined),
    };
    const ledger = holding("NVDA", "2024-06-01", 2, 1200);
    const failed = await check(ledger, provider);
    expect(failed.ledger).toEqual(ledger);
    expect(failed.applied).toEqual([]);
    expect(failed.preferences.lastFailure).toEqual({ at: now.toISOString(), code: "RATE_LIMITED" });
    await check(ledger, provider, failed.preferences, { now: new Date(now.getTime() + 1000) });
    expect(provider.getSplits).toHaveBeenCalledTimes(1);
  });

  it("counts a symbol with no US profile and does not request it", async () => {
    const provider = source([]);
    const ledger = [...holding("NVDA", "2024-06-01", 2, 1200), ...holding("ANON", "2024-06-01", 1, 10)];
    const result = await check(ledger, provider);
    expect(result.preferences.unmappedSymbols).toEqual(["ANON"]);
    expect(provider.getSplits).toHaveBeenCalledTimes(1);
  });

  it("does not post a split the user has ignored, and blocks auto-apply when the same-day close is missing", async () => {
    const splits = [{ date: "2024-06-10", numerator: 10, denominator: 1, rawRatio: "10:1" }];
    const ledger = holding("NVDA", "2024-06-01", 2, 1200);
    const ignored = await check(ledger, source(splits), {
      ...defaultAutoSplitPreferences(),
      ignored: [{ symbol: "NVDA", date: "2024-06-10" }],
    });
    expect(ignored.applied).toEqual([]);
    const stale = source(splits);
    stale.getLatestOnOrBefore = vi.fn(async () => ({ date: "2024-05-30", closeUsd: 1200 }));
    const missing = await check(ledger, stale);
    expect(missing.applied).toEqual([]);
    expect(missing.preferences.pendingConfirmations).toEqual([
      expect.objectContaining({ reason: "missingClose", date: "2024-06-10" }),
    ]);
  });
});
