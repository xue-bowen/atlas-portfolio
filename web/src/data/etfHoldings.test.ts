import { describe, expect, it, vi } from "vitest";
import { etfHoldingsEndpointFromBridge, fetchEtfHoldingsPage } from "./etfHoldings";

describe("etfHoldingsEndpointFromBridge", () => {
  it("reuses the Yahoo Worker origin and the local Vite path", () => {
    expect(etfHoldingsEndpointFromBridge("/api/yahoo-chart", true)).toBe("/api/etf-holdings");
    expect(etfHoldingsEndpointFromBridge(
      "https://atlas-yahoo-chart.atlas-portfolio.workers.dev/api/yahoo-chart",
    )).toBe("https://atlas-yahoo-chart.atlas-portfolio.workers.dev/api/etf-holdings");
    expect(etfHoldingsEndpointFromBridge("", false)).toBe("");
    expect(etfHoldingsEndpointFromBridge("", true)).toBe("/api/etf-holdings");
  });

  it("requests the first page with start, count, and optional search text", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      symbol: "VOO",
      fundName: "Vanguard S&P 500 ETF",
      expenseRatioPercent: 0.03,
      totalHoldings: 2,
      asOfDate: "2026-11-30",
      source: "Vanguard",
      start: 1,
      count: 20,
      query: "apple",
      matchedHoldings: 1,
      holdings: [],
      sectors: [],
      countries: [],
    })));
    await fetchEtfHoldingsPage(
      "https://atlas-yahoo-chart.atlas-portfolio.workers.dev/api/etf-holdings",
      { symbol: "VOO", start: 1, count: 20, query: "apple" },
      fetcher as typeof fetch,
    );
    expect(String(fetcher.mock.calls.at(0)?.at(0))).toBe(
      "https://atlas-yahoo-chart.atlas-portfolio.workers.dev/api/etf-holdings?symbol=VOO&start=1&count=20&q=apple",
    );
  });
});
