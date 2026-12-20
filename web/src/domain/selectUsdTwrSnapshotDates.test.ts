import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "./ledger";
import { selectUsdTwrSnapshotDates, weeklyCloseDates } from "./selectUsdTwrSnapshotDates";

describe("selectUsdTwrSnapshotDates", () => {
  it("keeps the first date, every external flow, weekly closes and the last completed close", () => {
    const events: LedgerEvent[] = [
      { id: "future", occurredAt: "2026-01-20", accountId: "anonymous", type: "CNY_DEPOSIT", amountCny: 1 },
      { id: "buy", occurredAt: "2026-01-06", accountId: "anonymous", type: "BUY", symbol: "TEST", quantity: 1, priceUsd: 1, feeUsd: 0 },
      { id: "deposit", occurredAt: "2026-01-01", accountId: "anonymous", type: "CNY_DEPOSIT", amountCny: 100 },
      { id: "conversion", occurredAt: "2026-01-06", accountId: "anonymous", type: "FX_TO_USD", amountCny: 7, amountUsd: 1 },
      { id: "withdrawal", occurredAt: "2026-01-07", accountId: "anonymous", type: "CNY_WITHDRAWAL", amountCny: 5 },
      { id: "cashback", occurredAt: "2026-01-13", accountId: "anonymous", type: "IN_KIND_CONTRIBUTION", symbol: "TEST", quantity: 0.1, priceUsd: 1, source: "CASHBACK_REWARD", currency: "USD" },
      { id: "usd-deposit", occurredAt: "2026-01-08", accountId: "anonymous", type: "USD_DEPOSIT", amountUsd: 20 },
      { id: "usd-withdrawal", occurredAt: "2026-01-12", accountId: "anonymous", type: "USD_WITHDRAWAL", amountUsd: 5 },
    ];
    const before = structuredClone(events);

    expect(selectUsdTwrSnapshotDates(events, "2026-01-14")).toEqual([
      "2026-01-01", // first ledger date
      "2026-01-02", // Friday close
      "2026-01-07", // withdrawal
      "2026-01-08", // USD deposit
      "2026-01-09", // Friday close
      "2026-01-12", // USD withdrawal
      "2026-01-13", // in-kind contribution
      "2026-01-14", // latest completed close
    ]);
    expect(events).toEqual(before);
  });

  it("thins a long trading history to weekly points", () => {
    const events: LedgerEvent[] = [
      { id: "deposit", occurredAt: "2026-01-01", accountId: "anonymous", type: "CNY_DEPOSIT", amountCny: 100_000 },
      ...Array.from({ length: 300 }, (_, index): LedgerEvent => ({
        id: `buy-${index}`,
        occurredAt: new Date(Date.UTC(2026, 0, 2 + index)).toISOString().slice(0, 10),
        accountId: "anonymous",
        type: "BUY",
        symbol: "TEST",
        quantity: 1,
        priceUsd: 1,
        feeUsd: 0,
      })),
    ];
    const dates = selectUsdTwrSnapshotDates(events, "2026-10-30");
    expect(dates.length).toBeLessThan(50);
    expect(dates[0]).toBe("2026-01-01");
    expect(dates.at(-1)).toBe("2026-10-30");
  });

  it("waits for a completed close before including a new ledger", () => {
    const events: LedgerEvent[] = [
      { id: "deposit", occurredAt: "2026-01-06", accountId: "anonymous", type: "CNY_DEPOSIT", amountCny: 100 },
    ];

    expect(selectUsdTwrSnapshotDates(events, "2026-01-05")).toEqual([]);
    expect(selectUsdTwrSnapshotDates(events, "2026-01-06")).toEqual(["2026-01-06"]);
  });

  it("rejects invalid dates", () => {
    expect(() => selectUsdTwrSnapshotDates([], "2026-02-30")).toThrow(/invalid/);
    expect(() => selectUsdTwrSnapshotDates([
      { id: "bad", occurredAt: "2026-02-30", accountId: "anonymous", type: "CNY_DEPOSIT", amountCny: 1 },
    ], "2026-03-01")).toThrow(/invalid/);
  });
});

describe("weeklyCloseDates", () => {
  it("lists Fridays after the start through the end", () => {
    expect(weeklyCloseDates("2026-01-02", "2026-01-23")).toEqual(["2026-01-09", "2026-01-16", "2026-01-23"]);
    expect(weeklyCloseDates("2026-01-01", "2026-01-01")).toEqual([]);
  });
});
