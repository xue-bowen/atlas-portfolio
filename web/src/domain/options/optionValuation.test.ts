import { describe, expect, it } from "vitest";
import { calculateBalances } from "../calculateBalances";
import { calculateCashValuation } from "../calculateCashValuation";
import { calculateHoldingsValuation, type PositionSecurityMapping } from "../calculateHoldingsValuation";
import { calculatePortfolioValuation } from "../calculatePortfolioValuation";
import type { LedgerEvent } from "../ledger";
import type { SecurityQuote } from "../marketData";
import { calculateOptionsValuation } from "./calculateOptionsValuation";
import { optionContractKey } from "./optionContract";
import { latestFillsByContract, marksForLedger, resolveOptionMark, type OptionMark } from "./optionMarks";
import { buy, contract, trade, usdFunding } from "./testLedger";

const XYZ_50P = contract("XYZ", "2026-12-18", 50, "PUT");
const XYZ_55C = contract("XYZ", "2026-12-18", 55, "CALL");
const KEY_50P = optionContractKey(XYZ_50P);

const mapping: PositionSecurityMapping = {
  positionSymbol: "XYZ",
  security: { symbol: "XYZ", exchange: "NASDAQ", currency: "USD", assetType: "STOCK" },
};
function quote(price: number, date = "2026-12-04"): SecurityQuote {
  return {
    kind: "SECURITY_QUOTE",
    security: mapping.security,
    price,
    marketTimestamp: `${date}T21:00:00.000Z`,
    fetchedAt: `${date}T22:00:00.000Z`,
    provider: "ANONYMOUS_TEST",
    sourceInstitution: "Anonymous exchange",
    isDelayed: true,
  } as SecurityQuote;
}
const mark = (date: string, markUsd: number, key = KEY_50P): OptionMark => ({ contractKey: key, date, markUsd, source: "MANUAL" });

describe("option mark ladder", () => {
  const base = { contract: XYZ_50P, marks: [] as OptionMark[] };

  it("uses the newer of the manual mark and the latest trade price; manual wins on the same date", () => {
    const fill = { date: "2026-11-02", premiumUsd: 1.2 };
    expect(resolveOptionMark({ ...base, date: "2026-11-10", latestFill: fill })).toMatchObject({
      source: "FILL",
      markUsd: 1.2,
      markDate: "2026-11-02",
    });
    expect(
      resolveOptionMark({ ...base, date: "2026-11-10", latestFill: fill, marks: [mark("2026-11-09", 0.8), mark("2026-11-05", 0.9)] }),
    ).toMatchObject({ source: "MANUAL", markUsd: 0.8, markDate: "2026-11-09" });
    expect(resolveOptionMark({ ...base, date: "2026-11-10", latestFill: fill, marks: [mark("2026-11-02", 1.0)] })).toMatchObject({
      source: "MANUAL",
      markUsd: 1.0,
    });
    expect(
      resolveOptionMark({ ...base, date: "2026-11-10", latestFill: { date: "2026-11-09", premiumUsd: 0.7 }, marks: [mark("2026-11-08", 1.0)] }),
    ).toMatchObject({ source: "FILL", markUsd: 0.7 });
  });

  it("ignores marks dated after the valuation date and marks of other contracts", () => {
    const result = resolveOptionMark({
      ...base,
      date: "2026-11-10",
      latestFill: { date: "2026-11-02", premiumUsd: 1.2 },
      marks: [mark("2026-11-11", 0.1), mark("2026-11-09", 9, "OTHER|2026-12-18|PUT|50000|100")],
    });
    expect(result).toMatchObject({ source: "FILL", markUsd: 1.2 });
  });

  it("raises a stale price to intrinsic value and flags it", () => {
    expect(
      resolveOptionMark({ ...base, date: "2026-11-10", latestFill: { date: "2026-11-02", premiumUsd: 1.2 }, underlyingPrice: 45 }),
    ).toMatchObject({ source: "FILL", markUsd: 5, raisedToIntrinsic: true });
  });

  it("falls back to intrinsic value, then to missing (never zero)", () => {
    expect(resolveOptionMark({ ...base, date: "2026-11-10", underlyingPrice: 47.5 })).toMatchObject({
      source: "INTRINSIC",
      markUsd: 2.5,
    });
    const missing = resolveOptionMark({ ...base, date: "2026-11-10" });
    expect(missing.source).toBe("MISSING");
    expect(missing.markUsd).toBeUndefined();
  });

  it("values a contract past expiry at intrinsic value and flags it unresolved", () => {
    expect(
      resolveOptionMark({ ...base, date: "2026-12-21", latestFill: { date: "2026-11-02", premiumUsd: 1.2 }, underlyingPrice: 52 }),
    ).toMatchObject({ source: "INTRINSIC", markUsd: 0, expiredUnresolved: true });
    expect(resolveOptionMark({ ...base, date: "2026-12-21", latestFill: { date: "2026-11-02", premiumUsd: 1.2 } })).toMatchObject({
      source: "MISSING",
      expiredUnresolved: true,
    });
  });

  it("finds the latest fill per contract", () => {
    const events: LedgerEvent[] = [
      trade("2026-11-02", "SELL_TO_OPEN", XYZ_50P, 1, 1.2),
      trade("2026-11-05", "SELL_TO_OPEN", XYZ_50P, 1, 1.5),
      trade("2026-11-05", "SELL_TO_OPEN", XYZ_50P, 1, 1.4),
      trade("2026-11-09", "BUY_TO_CLOSE", XYZ_50P, 1, 0.9),
    ];
    expect(latestFillsByContract(events, "2026-11-06").get(KEY_50P)).toEqual({ date: "2026-11-05", premiumUsd: 1.4 });
    expect(latestFillsByContract(events, "2026-11-01").size).toBe(0);
  });

  it("keeps only marks of contracts in the ledger, sorted, for backups", () => {
    const events: LedgerEvent[] = [trade("2026-11-02", "SELL_TO_OPEN", XYZ_50P, 1, 1.2)];
    expect(marksForLedger(events, [mark("2026-11-09", 1), mark("2026-11-03", 2), mark("2026-11-03", 3, "GONE|2026-12-18|PUT|1000|100")])).toEqual([
      mark("2026-11-03", 2),
      mark("2026-11-09", 1),
    ]);
  });
});

function valuationFor(events: LedgerEvent[], options: { marks?: OptionMark[]; quotes?: SecurityQuote[]; date?: string } = {}) {
  const balances = calculateBalances(events);
  return calculateOptionsValuation({
    optionPositions: balances.optionPositions,
    stockPositions: balances.positions,
    usdCash: balances.usdCash,
    date: options.date ?? "2026-12-04",
    ledger: events,
    marks: options.marks ?? [],
    securityMappings: [mapping],
    securityQuotes: options.quotes ?? [],
  });
}

describe("options valuation", () => {
  it("shows long contracts as assets and short contracts as liabilities", () => {
    const events = [
      ...usdFunding("2026-11-01", 10_000),
      trade("2026-11-02", "BUY_TO_OPEN", XYZ_55C, 2, 1, 1.3),
      trade("2026-11-02", "SELL_TO_OPEN", XYZ_50P, 1, 1.2, 0.65),
    ];
    const result = valuationFor(events, {
      marks: [mark("2026-12-03", 0.5), mark("2026-12-03", 1.75, optionContractKey(XYZ_55C))],
      quotes: [quote(54)],
    });
    const put = result.positions.find((position) => position.key === KEY_50P)!;
    const call = result.positions.find((position) => position.key !== KEY_50P)!;
    expect(call).toMatchObject({ side: "LONG", valueUsd: 350, daysToExpiry: 14, moneyness: "OTM" });
    expect(call.unrealizedPnlUsd).toBeCloseTo(350 - 201.3, 6);
    expect(call.breakevenUsd).toBeCloseTo(55 + 201.3 / 200, 6);
    expect(put).toMatchObject({ side: "SHORT", valueUsd: -50, coverage: "CASH_SECURED", assignmentCashUsd: 5_000 });
    expect(put.unrealizedPnlUsd).toBeCloseTo(119.35 - 50, 6);
    expect(result.longValueUsd).toBe(350);
    expect(result.shortLiabilityUsd).toBe(50);
    expect(result.netValueUsd).toBe(300);
    expect(result.missingCount).toBe(0);
    expect(result.estimatedCount).toBe(0);
  });

  it("labels short calls covered, partly covered or naked; short puts cash-secured or naked", () => {
    const calls = [
      ...usdFunding("2026-11-01", 1_000),
      buy("2026-11-01", "XYZ", 150, 1),
      trade("2026-11-02", "SELL_TO_OPEN", XYZ_55C, 1, 1),
      trade("2026-11-02", "SELL_TO_OPEN", { ...XYZ_55C, expiry: "2027-01-15" }, 2, 1),
    ];
    const labels = valuationFor(calls).positions.map((position) => [position.coverage, position.coveredContracts]);
    expect(labels).toEqual([
      ["COVERED", 1],
      ["NAKED", 0],
    ]);
    // 150 shares and only the two-contract short: one of two contracts covered.
    const partly = [...calls.slice(0, 3), calls[4]];
    expect(valuationFor(partly).positions.map((position) => [position.coverage, position.coveredContracts])).toEqual([
      ["PARTLY_COVERED", 1],
    ]);

    const puts = [
      ...usdFunding("2026-11-01", 7_000),
      trade("2026-11-02", "SELL_TO_OPEN", XYZ_50P, 1, 1),
      trade("2026-11-02", "SELL_TO_OPEN", { ...XYZ_50P, expiry: "2027-01-15" }, 1, 1),
      trade("2026-11-02", "SELL_TO_OPEN", { ...XYZ_50P, expiry: "2027-02-19" }, 3, 1),
    ];
    // Cash 7,500 secures the first put (5,000); the rest is not enough for the second.
    expect(valuationFor(puts).positions.map((position) => position.coverage)).toEqual(["CASH_SECURED", "NAKED", "NAKED"]);
    const rich = [...usdFunding("2026-11-01", 20_000), ...puts.slice(2)];
    expect(valuationFor(rich).positions.map((position) => position.coverage)).toEqual(["CASH_SECURED", "CASH_SECURED", "PARTLY_CASH_SECURED"]);
    // Long positions get no label.
    expect(valuationFor([...usdFunding("2026-11-01", 1_000), trade("2026-11-02", "BUY_TO_OPEN", XYZ_50P, 1, 1)]).positions[0].coverage).toBeUndefined();
  });

  it("counts estimates, expired-unresolved and expiring-soon contracts", () => {
    const events = [...usdFunding("2026-11-01", 10_000), trade("2026-11-02", "BUY_TO_OPEN", XYZ_55C, 1, 1)];
    expect(valuationFor(events, { date: "2026-12-14" })).toMatchObject({ expiringSoonCount: 1, expiredUnresolvedCount: 0 });
    const expired = valuationFor(events, { date: "2026-12-21", quotes: [quote(57, "2026-12-18")] });
    expect(expired).toMatchObject({ expiredUnresolvedCount: 1, estimatedCount: 1, netValueUsd: 200 });
    expect(expired.positions[0].daysToExpiry).toBe(-3);
    const missing = valuationFor(events, { date: "2026-12-21" });
    expect(missing.netValueUsd).toBeUndefined();
    expect(missing.missingCount).toBe(1);
  });
});

describe("portfolio value with options", () => {
  function portfolio(events: LedgerEvent[], options: { marks?: OptionMark[]; quotes?: SecurityQuote[]; date?: string; usdCnyRate?: number } = {}) {
    const balances = calculateBalances(events);
    const usdCnyRate = "usdCnyRate" in options ? options.usdCnyRate : 7;
    const quotes = options.quotes ?? [];
    return calculatePortfolioValuation({
      cashValuation: calculateCashValuation({ cnyCash: balances.cnyCash, hkdCash: 0, usdCash: balances.usdCash, usdCnyRate }),
      holdingsValuation: calculateHoldingsValuation(balances.positions, [mapping], quotes),
      optionsValuation: valuationFor(events, options),
      usdCnyRate,
    });
  }

  it("selling to open leaves NAV unchanged apart from the fee", () => {
    const before = portfolio(usdFunding("2026-11-01", 10_000));
    const after = portfolio([...usdFunding("2026-11-01", 10_000), trade("2026-11-02", "SELL_TO_OPEN", XYZ_50P, 1, 1.2, 0.65)], {
      date: "2026-11-02",
    });
    expect(after.optionsNetValueUsd).toBeCloseTo(-120, 6);
    expect(after.totalPortfolioValueCny! - before.totalPortfolioValueCny!).toBeCloseTo(-0.65 * 7, 6);
  });

  it("adds long value and subtracts short liability in CNY", () => {
    const events = [...usdFunding("2026-11-01", 10_000), trade("2026-11-02", "BUY_TO_OPEN", XYZ_55C, 1, 1)];
    const result = portfolio(events, { marks: [mark("2026-12-03", 2.5, optionContractKey(XYZ_55C))] });
    expect(result.optionsNetValueUsd).toBe(250);
    expect(result.optionsNetValueCny).toBe(1_750);
    expect(result.totalPortfolioValueCny).toBeCloseTo((10_000 - 100 + 250) * 7, 6);
  });

  it("makes the total unavailable, not zero, when a mark is missing", () => {
    const events = [...usdFunding("2026-11-01", 10_000), trade("2026-11-02", "BUY_TO_OPEN", XYZ_55C, 1, 1)];
    const result = portfolio(events, { date: "2026-12-21" });
    expect(result.totalPortfolioValueCny).toBeUndefined();
    expect(result.unavailableReasons).toContain("OPTION_MARK_MISSING");
  });

  it("needs USD/CNY to translate option value", () => {
    const events = [...usdFunding("2026-11-01", 10_000), trade("2026-11-02", "BUY_TO_OPEN", XYZ_55C, 1, 1)];
    const result = portfolio(events, { usdCnyRate: undefined });
    expect(result.totalPortfolioValueCny).toBeUndefined();
    expect(result.unavailableReasons).toContain("USD_CNY_RATE_UNAVAILABLE");
  });

  it("is unchanged for a ledger without options", () => {
    const events = usdFunding("2026-11-01", 10_000);
    const result = portfolio(events);
    expect(result).not.toHaveProperty("optionsNetValueUsd");
    expect(result.totalPortfolioValueCny).toBe(70_000);
    expect(result.unavailableReasons).toEqual([]);
  });
});
