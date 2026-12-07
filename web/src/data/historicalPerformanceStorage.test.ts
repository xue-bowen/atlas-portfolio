import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../domain/ledger";
import type { ReadyHistoricalPerformance } from "./calculateHistoricalPerformance";
import {
  HISTORICAL_PERFORMANCE_STORAGE_KEY,
  historicalPerformanceInputHash,
  loadStoredHistoricalPerformance,
  saveStoredHistoricalPerformance,
} from "./historicalPerformanceStorage";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    values,
  };
}

const ledger: LedgerEvent[] = [
  { id: "deposit", occurredAt: "2026-01-01", accountId: "anonymous", type: "CNY_DEPOSIT", amountCny: 100 },
];

const result: ReadyHistoricalPerformance = {
  status: "READY", cumulativeReturn: 0.1, startDate: "2026-01-01", endDate: "2026-01-02", snapshotCount: 2,
  benchmarks: [],
  points: [
    { date: "2026-01-01", navUsd: 10, netExternalFlowUsd: 10, periodReturn: null, cumulativeReturn: 0, growthIndex: 100 },
    { date: "2026-01-02", navUsd: 11, netExternalFlowUsd: 0, periodReturn: 0.1, cumulativeReturn: 0.1, growthIndex: 110 },
  ],
  cnyPoints: [],
  coverage: { requestedDateCount: 2, plottedDateCount: 2, startsAtFirstDate: true, issueGroups: [] },
};

describe("historical performance storage", () => {
  it("hash changes with the ledger, profiles and end date", () => {
    const base = historicalPerformanceInputHash(ledger, [], "2026-01-02");
    expect(historicalPerformanceInputHash(structuredClone(ledger), [], "2026-01-02")).toBe(base);
    expect(historicalPerformanceInputHash([{ id: "deposit", occurredAt: "2026-01-01", accountId: "anonymous", type: "CNY_DEPOSIT", amountCny: 101 }], [], "2026-01-02")).not.toBe(base);
    expect(historicalPerformanceInputHash(ledger, [], "2026-01-03")).not.toBe(base);
    expect(historicalPerformanceInputHash(ledger, [{
      positionSymbol: "TEST", security: { symbol: "TEST", exchange: "ANON", currency: "USD", assetType: "ETF" },
    }], "2026-01-02")).not.toBe(base);
  });

  it("round-trips a READY result and ignores malformed data", () => {
    const storage = memoryStorage();
    expect(loadStoredHistoricalPerformance(storage)).toBeUndefined();
    const record = { version: 1 as const, inputHash: "abc", savedAt: "2026-01-03T00:00:00.000Z", result };
    expect(saveStoredHistoricalPerformance(record, storage)).toBe(true);
    expect(loadStoredHistoricalPerformance(storage)).toEqual(record);

    storage.setItem(HISTORICAL_PERFORMANCE_STORAGE_KEY, "{not json");
    expect(loadStoredHistoricalPerformance(storage)).toBeUndefined();
    storage.setItem(HISTORICAL_PERFORMANCE_STORAGE_KEY, JSON.stringify({ ...record, version: 2 }));
    expect(loadStoredHistoricalPerformance(storage)).toBeUndefined();
  });

  it("reports a failed save instead of throwing", () => {
    expect(saveStoredHistoricalPerformance(
      { version: 1, inputHash: "abc", savedAt: "x", result },
      { setItem() { throw new Error("QuotaExceededError"); } },
    )).toBe(false);
  });
});
