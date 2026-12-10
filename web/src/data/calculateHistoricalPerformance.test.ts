import { translateRef } from "../i18n/translate";
import { describe, expect, it, vi } from "vitest";
import type { PositionSecurityMapping } from "../domain/calculateHoldingsValuation";
import type { LedgerEvent } from "../domain/ledger";
import type { FxRate, SecurityQuote } from "../domain/marketData";
import { calculateHistoricalPerformance, type HistoricalPerformanceSources } from "./calculateHistoricalPerformance";

const mapping: PositionSecurityMapping = {
  positionSymbol: "TEST",
  security: { symbol: "TEST", exchange: "ANON", currency: "USD", assetType: "ETF" },
};

const ledger: LedgerEvent[] = [
  { id: "deposit", occurredAt: "2026-01-01", accountId: "anonymous", type: "CNY_DEPOSIT", amountCny: 7_000 },
  { id: "fx", occurredAt: "2026-01-02", accountId: "anonymous", type: "FX_TO_USD", amountCny: 7_000, amountUsd: 1_000 },
  { id: "buy", occurredAt: "2026-01-06", accountId: "anonymous", type: "BUY", symbol: "TEST", quantity: 10, priceUsd: 100, feeUsd: 0 },
  { id: "deposit-2", occurredAt: "2026-01-14", accountId: "anonymous", type: "CNY_DEPOSIT", amountCny: 700 },
];

function fx(date: string): FxRate {
  return {
    kind: "FX_RATE", pair: { baseCurrency: "USD", quoteCurrency: "CNY" }, rate: 7,
    marketTimestamp: `${date}T00:00:00.000Z`, fetchedAt: "2026-02-01T00:00:00.000Z",
    provider: "ANONYMOUS_TEST", sourceInstitution: "Anonymous", isDelayed: true,
  };
}

function quote(date: string, price: number): SecurityQuote {
  return {
    kind: "SECURITY_QUOTE", security: mapping.security, price,
    marketTimestamp: `${date}T00:00:00.000Z`, fetchedAt: "2026-02-01T00:00:00.000Z",
    provider: "ANONYMOUS_TEST", sourceInstitution: "Anonymous", isDelayed: true,
  };
}

function sources(overrides: Partial<HistoricalPerformanceSources> = {}): HistoricalPerformanceSources {
  return {
    fxSource: { async getFxRate(request) { return { rate: fx(request.date!) }; } },
    quoteSource: { async getSecurityQuote(request) { return { quote: quote(request.date!, request.date! < "2026-01-10" ? 100 : 110) }; } },
    loadBenchmarks: vi.fn(async () => []),
    ...overrides,
  };
}

describe("calculateHistoricalPerformance", () => {
  it("values weekly closes plus flow dates and returns a complete series", async () => {
    const deps = sources();
    const result = await calculateHistoricalPerformance(ledger, [mapping], "2026-01-16", deps);
    expect(result.status).toBe("READY");
    if (result.status !== "READY") return;
    expect(result.points.map((point) => point.date)).toEqual([
      "2026-01-01", "2026-01-02", "2026-01-09", "2026-01-14", "2026-01-16",
    ]);
    expect(result.cumulativeReturn).toBeCloseTo(0.1);
    expect(result.coverage).toEqual({ requestedDateCount: 5, plottedDateCount: 5, startsAtFirstDate: true, issueGroups: [] });
    expect(deps.loadBenchmarks).toHaveBeenCalledWith("2026-01-01", "2026-01-16", result.points.map((point) => point.date));
  });

  it("plots the valid range and groups issues when some dates cannot be valued", async () => {
    const result = await calculateHistoricalPerformance(ledger, [mapping], "2026-01-16", sources({
      quoteSource: {
        async getSecurityQuote(request) {
          if (request.date === "2026-01-09") throw new Error("No close for TEST.");
          return { quote: quote(request.date!, 110) };
        },
      },
    }));
    expect(result.status).toBe("READY");
    if (result.status !== "READY") return;
    expect(result.points.map((point) => point.date)).toEqual(["2026-01-01", "2026-01-02", "2026-01-14", "2026-01-16"]);
    expect(result.coverage.plottedDateCount).toBe(4);
    expect(result.coverage.issueGroups).toEqual([
      expect.objectContaining({ kind: "SECURITY_QUOTE", symbol: "TEST", dateCount: 1, message: "No close for TEST." }),
    ]);
  });

  it("reports one grouped issue instead of one per date when nothing can be plotted", async () => {
    const result = await calculateHistoricalPerformance(ledger, [], "2026-01-16", sources());
    expect(result.status).toBe("READY");
    if (result.status !== "READY") return;
    // Before the buy there are no holdings, so the early range is still valid.
    expect(result.points.map((point) => point.date)).toEqual(["2026-01-01", "2026-01-02"]);
    expect(result.coverage.startsAtFirstDate).toBe(true);
    expect(result.coverage.issueGroups).toEqual([
      expect.objectContaining({ kind: "SECURITY_PROFILE", symbol: "TEST", dateCount: 3 }),
    ]);

    const none = await calculateHistoricalPerformance(ledger, [mapping], "2026-01-16", sources({
      fxSource: { async getFxRate() { throw new Error("FX offline"); } },
    }));
    expect(none).toEqual({
      status: "UNAVAILABLE",
      reasons: [expect.anything()],
      issueGroups: [expect.objectContaining({ kind: "USD_CNY", dateCount: 5 })],
    });
    if (none.status !== "UNAVAILABLE") throw new Error("expected UNAVAILABLE");
    expect(none.reasons.map((reason) => translateRef("en", reason))).toEqual(["FX offline"]);
    expect(translateRef("zh-Hans", none.reasons[0])).toBe("出现错误：FX offline");
  });

  it("needs a completed close after the first ledger date", async () => {
    const result = await calculateHistoricalPerformance(ledger, [mapping], "2026-01-01", sources());
    if (result.status !== "UNAVAILABLE") throw new Error("expected UNAVAILABLE");
    expect(translateRef("en", result.reasons[0])).toMatch(/completed close/);
    expect(translateRef("zh-Hans", result.reasons[0])).toMatch(/收盘日/);
  });

  it("stops when aborted", async () => {
    const controller = new AbortController();
    controller.abort(new Error("superseded"));
    await expect(calculateHistoricalPerformance(ledger, [mapping], "2026-01-16", sources(), { signal: controller.signal }))
      .rejects.toThrow("superseded");
  });
});
