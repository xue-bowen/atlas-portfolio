import { describe, expect, it, vi } from "vitest";
import type { PositionSecurityMapping } from "../domain/calculateHoldingsValuation";
import {
  lookupUnmappedSecurityProfiles,
  mergeLookedUpProfiles,
  unattemptedUnmappedSymbols,
  unmappedPositionSymbols,
} from "./autoSaveSecurityProfiles";
import type { YahooSecurityLookupResult } from "./yahooSecurityLookup";

const voo: PositionSecurityMapping = {
  positionSymbol: "VOO",
  security: { symbol: "VOO", exchange: "NYSE ARCA", currency: "USD", assetType: "ETF" },
};

function mapped(symbol: string, exchange: string, assetType: "STOCK" | "ETF"): YahooSecurityLookupResult {
  return {
    status: "mapped",
    mapping: { security: { symbol, exchange, currency: "USD", assetType } },
  };
}

describe("automatic security-profile lookup", () => {
  it("saves supported unmapped tickers and skips already mapped ones", async () => {
    const lookup = vi.fn(async (symbol: string) => {
      if (symbol === "AAPL") return mapped("AAPL", "NASDAQ", "STOCK");
      if (symbol === "QQQ") return mapped("QQQ", "NASDAQ", "ETF");
      return { status: "unsupported" } as const;
    });

    await expect(lookupUnmappedSecurityProfiles(["VOO", "AAPL", "QQQ"], [voo], lookup)).resolves.toEqual([
      { positionSymbol: "AAPL", security: { symbol: "AAPL", exchange: "NASDAQ", currency: "USD", assetType: "STOCK" } },
      { positionSymbol: "QQQ", security: { symbol: "QQQ", exchange: "NASDAQ", currency: "USD", assetType: "ETF" } },
    ]);
    expect(lookup).toHaveBeenCalledTimes(2);
    expect(unmappedPositionSymbols(["VOO", "AAPL"], [voo])).toEqual(["AAPL"]);
  });

  it("keeps existing profiles when Buy lookup fails or the listing is unsupported", async () => {
    const lookup = vi.fn(async (symbol: string) => {
      if (symbol === "TCEHY") return { status: "unsupported" } as const;
      throw new Error("offline");
    });

    await expect(lookupUnmappedSecurityProfiles(["AAPL", "TCEHY"], [voo], lookup)).resolves.toEqual([]);
    expect(mergeLookedUpProfiles([voo], [])).toEqual([voo]);
  });

  it("does not overwrite a profile saved while lookup was in flight", () => {
    const manual: PositionSecurityMapping = {
      positionSymbol: "AAPL",
      security: { symbol: "AAPL", exchange: "NASDAQ", currency: "USD", assetType: "STOCK" },
    };
    const lookedUp: PositionSecurityMapping = {
      positionSymbol: "AAPL",
      security: { symbol: "AAPL", exchange: "NYSE", currency: "USD", assetType: "ETF" },
    };
    expect(mergeLookedUpProfiles([voo, manual], [lookedUp])).toEqual([voo, manual]);
  });

  it("skips unmapped symbols that this session already auto-checked", () => {
    expect(unattemptedUnmappedSymbols(
      ["YUM", "TCEHY", "yum"],
      [voo],
      new Set(["TCEHY"]),
    )).toEqual(["YUM"]);
  });
});
