import { describe, expect, it, vi } from "vitest";
import type { FxPair, FxRate } from "../domain/marketData";
import { RangeHistoricalFxSource } from "./rangeHistoricalFxSource";

function rate(date: string, value: number, baseCurrency: FxPair["baseCurrency"] = "USD"): FxRate {
  return {
    kind: "FX_RATE",
    pair: { baseCurrency, quoteCurrency: "CNY" },
    rate: value,
    marketTimestamp: `${date}T00:00:00.000Z`,
    fetchedAt: "2026-03-01T00:00:00.000Z",
    provider: "ANONYMOUS_TEST",
    sourceInstitution: "Anonymous",
    isDelayed: true,
  };
}

const usd = { baseCurrency: "USD", quoteCurrency: "CNY" } as const;

describe("RangeHistoricalFxSource", () => {
  it("answers many dates from one range request per pair", async () => {
    const getFxRateRange = vi.fn(async () => [rate("2026-01-02", 7.1), rate("2026-01-05", 7.3)]);
    const fallback = { getFxRate: vi.fn() };
    const source = new RangeHistoricalFxSource("2026-01-01", "2026-01-31", { getFxRateRange }, fallback);

    const results = await Promise.all(
      ["2026-01-02", "2026-01-03", "2026-01-04", "2026-01-05", "2026-01-09"].map((date) =>
        source.getFxRate({ pair: usd, date })),
    );

    expect(getFxRateRange).toHaveBeenCalledTimes(1);
    expect(results.map((result) => result.rate.rate)).toEqual([7.1, 7.1, 7.1, 7.3, 7.3]);
    expect(fallback.getFxRate).not.toHaveBeenCalled();
  });

  it("falls back per date when the range fails, is too stale, or the date is outside it", async () => {
    const fallback = { getFxRate: vi.fn(async (request: { date?: string }) => ({ rate: rate(request.date!, 6.9) })) };
    const failing = new RangeHistoricalFxSource("2026-01-01", "2026-01-31", {
      getFxRateRange: vi.fn(async () => { throw new Error("offline"); }),
    }, fallback);
    expect((await failing.getFxRate({ pair: usd, date: "2026-01-10" })).rate.rate).toBe(6.9);

    const sparse = new RangeHistoricalFxSource("2026-01-01", "2026-01-31", {
      getFxRateRange: vi.fn(async () => [rate("2026-01-01", 7)]),
    }, fallback);
    expect((await sparse.getFxRate({ pair: usd, date: "2026-01-20" })).rate.rate).toBe(6.9);
    expect((await sparse.getFxRate({ pair: usd, date: "2026-02-10" })).rate.rate).toBe(6.9);
    expect(fallback.getFxRate).toHaveBeenCalledTimes(3);
  });
});
