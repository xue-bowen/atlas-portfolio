import { describe, expect, it, vi } from "vitest";
import {
  lookupYahooSecurity,
  mapYahooChartMeta,
  yahooLookupSymbol,
} from "./yahooSecurityLookup";

function chartBody(meta: Record<string, unknown>) {
  return { chart: { error: null, result: [{ meta }] } };
}

const samples = {
  AAPL: {
    symbol: "AAPL", currency: "USD", exchangeName: "NMS", instrumentType: "EQUITY",
    shortName: "Apple Inc.", longName: "Apple Inc.",
  },
  "BRK-B": {
    symbol: "BRK-B", currency: "USD", exchangeName: "NYQ", instrumentType: "EQUITY",
    shortName: "Berkshire Hathaway Inc. New", longName: "Berkshire Hathaway Inc.",
  },
  VOO: {
    symbol: "VOO", currency: "USD", exchangeName: "PCX", instrumentType: "ETF",
    shortName: "Vanguard S&P 500 ETF", longName: "Vanguard S&P 500 ETF",
  },
  QQQ: {
    symbol: "QQQ", currency: "USD", exchangeName: "NGM", instrumentType: "ETF",
    shortName: "Invesco QQQ Trust, Series 1", longName: "Invesco QQQ Trust",
  },
} as const;

describe("Yahoo security lookup mapping", () => {
  it("maps AAPL, BRK.B, VOO, and QQQ onto Atlas profile fields", () => {
    expect(mapYahooChartMeta(samples.AAPL, "aapl")).toEqual({
      status: "mapped",
      mapping: {
        security: { symbol: "AAPL", exchange: "NASDAQ", currency: "USD", assetType: "STOCK" },
        name: "Apple Inc.",
      },
    });
    expect(mapYahooChartMeta(samples["BRK-B"], "BRK.B")).toEqual({
      status: "mapped",
      mapping: {
        security: { symbol: "BRK.B", exchange: "NYSE", currency: "USD", assetType: "STOCK" },
        name: "Berkshire Hathaway Inc.",
      },
    });
    expect(mapYahooChartMeta(samples.VOO, "VOO")).toMatchObject({
      status: "mapped",
      mapping: { security: { symbol: "VOO", exchange: "NYSE ARCA", currency: "USD", assetType: "ETF" } },
    });
    expect(mapYahooChartMeta(samples.QQQ, "QQQ")).toMatchObject({
      status: "mapped",
      mapping: { security: { symbol: "QQQ", exchange: "NASDAQ", currency: "USD", assetType: "ETF" } },
    });
  });

  it.each([
    ["TCEHY", { symbol: "TCEHY", currency: "USD", exchangeName: "PNK", instrumentType: "EQUITY" }],
    ["0700.HK", { symbol: "0700-HK", currency: "HKD", exchangeName: "HKG", instrumentType: "EQUITY" }],
    ["VTSAX", { symbol: "VTSAX", currency: "USD", exchangeName: "NAS", instrumentType: "MUTUALFUND" }],
    ["BTC-USD", { symbol: "BTC-USD", currency: "USD", exchangeName: "CCC", instrumentType: "CRYPTOCURRENCY" }],
    ["ARKK", { symbol: "ARKK", currency: "USD", exchangeName: "BTS", instrumentType: "ETF" }],
    ["AZN.L", { symbol: "AZN-L", currency: "GBp", exchangeName: "LSE", instrumentType: "EQUITY" }],
  ])("leaves unsupported listing %s unmapped", (symbol, meta) => {
    expect(mapYahooChartMeta(meta, symbol)).toEqual({ status: "unsupported" });
  });

  it("converts class-share dots only for the Yahoo request symbol", () => {
    expect(yahooLookupSymbol(" brk.b ")).toBe("BRK-B");
    expect(yahooLookupSymbol("BRK.B")).toBe("BRK-B");
  });
});

describe("Yahoo security lookup requests", () => {
  it("requests the hyphenated Yahoo symbol and keeps the typed ledger symbol", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify(chartBody(samples["BRK-B"]))));
    await expect(lookupYahooSecurity("BRK.B", "/api/yahoo-chart", fetcher)).resolves.toMatchObject({
      status: "mapped",
      mapping: { security: { symbol: "BRK.B", exchange: "NYSE", assetType: "STOCK" } },
    });
    expect(fetcher).toHaveBeenCalledWith(
      "/api/yahoo-chart?symbol=BRK-B",
      expect.objectContaining({ headers: { Accept: "application/json" } }),
    );
  });

  it("returns unavailable when the Yahoo bridge is not configured", async () => {
    const fetcher = vi.fn();
    await expect(lookupYahooSecurity("AAPL", "", fetcher)).resolves.toEqual({
      status: "unavailable",
      reason: "NO_BRIDGE",
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("returns unavailable on network failure without throwing", async () => {
    const fetcher = vi.fn(async () => {
      throw new Error("offline");
    });
    await expect(lookupYahooSecurity("VOO", "/api/yahoo-chart", fetcher)).resolves.toEqual({
      status: "unavailable",
      reason: "NETWORK",
    });
  });
});
