import { describe, expect, it } from "vitest";
import { calculateDailyPortfolioSnapshots } from "../domain/calculateDailyPortfolioSnapshots";
import type { PositionSecurityMapping } from "../domain/calculateHoldingsValuation";
import { calculateUsdTwrSeries } from "../domain/calculateUsdTwrSeries";
import type { LedgerEvent } from "../domain/ledger";
import type { FxRate, SecurityQuote } from "../domain/marketData";
import { optionContractKey } from "../domain/options/optionContract";
import { contract, trade, usdFunding } from "../domain/options/testLedger";
import { historicalPerformanceInputHash } from "./historicalPerformanceStorage";
import { loadHistoricalValuationInputs, type HistoricalFxSource, type HistoricalQuoteSource } from "./loadHistoricalValuationInputs";

const mapping: PositionSecurityMapping = {
  positionSymbol: "XYZ",
  security: { symbol: "XYZ", exchange: "ANON", currency: "USD", assetType: "STOCK" },
};
const CALL = contract("XYZ", "2026-03-20", 50, "CALL");

function rate(date: string): FxRate {
  return {
    kind: "FX_RATE",
    pair: { baseCurrency: "USD", quoteCurrency: "CNY" },
    rate: 7,
    marketTimestamp: `${date}T00:00:00.000Z`,
    fetchedAt: "2026-04-01T00:00:00.000Z",
    provider: "ANONYMOUS_TEST",
    sourceInstitution: "Anonymous reference source",
    isDelayed: true,
  };
}
function quote(date: string, price: number): SecurityQuote {
  return {
    kind: "SECURITY_QUOTE",
    security: mapping.security,
    price,
    marketTimestamp: `${date}T00:00:00.000Z`,
    fetchedAt: "2026-04-01T00:00:00.000Z",
    provider: "ANONYMOUS_TEST",
    sourceInstitution: "Anonymous exchange",
    isDelayed: true,
  };
}

const fxSource: HistoricalFxSource = { getFxRate: async ({ date }) => ({ rate: rate(date!) }) };
const underlyingPrices: Record<string, number> = { "2026-01-05": 50, "2026-01-09": 53, "2026-03-23": 56 };
const requested: string[] = [];
const quoteSource: HistoricalQuoteSource = {
  async getSecurityQuote({ date }) {
    requested.push(date!);
    const price = underlyingPrices[date!];
    if (price === undefined) throw new Error("No close.");
    return { quote: quote(date!, price) };
  },
};

const ledger: LedgerEvent[] = [
  ...usdFunding("2026-01-05", 1_000),
  trade("2026-01-05", "BUY_TO_OPEN", CALL, 1, 2, 1),
];

describe("historical valuation with options", () => {
  it("values open options with the latest trade price, manual marks and underlying closes", async () => {
    const loaded = await loadHistoricalValuationInputs(ledger, ["2026-01-05", "2026-01-09"], [mapping], fxSource, quoteSource, {
      optionMarks: [{ contractKey: optionContractKey(CALL), date: "2026-01-08", markUsd: 3.5, source: "MANUAL" }],
    });
    expect(loaded.status).toBe("READY");
    expect(requested).toContain("2026-01-09");
    const snapshots = calculateDailyPortfolioSnapshots(ledger, loaded.inputs);
    // Day 1: valued at the fill (2.00) → NAV = cash 799 + 200.
    expect(snapshots[0].optionsValueUsd).toBe(200);
    expect(snapshots[0].navCny).toBeCloseTo((799 + 200) * 7, 6);
    // Day 2: manual mark 3.50 (intrinsic 3.00 is lower).
    expect(snapshots[1].optionsValueUsd).toBe(350);
    const twr = calculateUsdTwrSeries(snapshots);
    expect(twr[1].periodReturn).toBeCloseTo((799 + 350) / (799 + 200) - 1, 9);
    // Premiums are internal: the only external flow is the funding deposit.
    expect(snapshots.flatMap((snapshot) => snapshot.externalFlows.map((flow) => flow.category))).toEqual(["CASH_CONTRIBUTION"]);
  });

  it("reports a missing option mark instead of valuing the contract at zero", async () => {
    const loaded = await loadHistoricalValuationInputs(ledger, ["2026-01-05", "2026-03-24"], [mapping], fxSource, quoteSource);
    expect(loaded.status).toBe("UNAVAILABLE");
    if (loaded.status !== "UNAVAILABLE") return;
    expect(loaded.issues).toEqual([
      { date: "2026-03-24", kind: "OPTION_MARK", symbol: "XYZ260320C00050000", message: "No mark for option XYZ260320C00050000 on 2026-03-24." },
    ]);
  });

  it("does not need the underlying profile while a trade price exists", async () => {
    const loaded = await loadHistoricalValuationInputs(ledger, ["2026-01-05", "2026-01-09"], [], fxSource, quoteSource);
    expect(loaded.status).toBe("READY");
  });

  it("keeps the stored-result hash unchanged unless option marks for ledger contracts exist", () => {
    const plain = usdFunding("2026-01-05", 1_000);
    const hash = historicalPerformanceInputHash(plain, [mapping], "2026-03-31");
    expect(historicalPerformanceInputHash(plain, [mapping], "2026-03-31", [])).toBe(hash);
    const unrelated = [{ contractKey: optionContractKey(CALL), date: "2026-01-08", markUsd: 1, source: "MANUAL" as const }];
    expect(historicalPerformanceInputHash(plain, [mapping], "2026-03-31", unrelated)).toBe(hash);
    expect(historicalPerformanceInputHash(ledger, [mapping], "2026-03-31", unrelated)).not.toBe(
      historicalPerformanceInputHash(ledger, [mapping], "2026-03-31"),
    );
  });
});
