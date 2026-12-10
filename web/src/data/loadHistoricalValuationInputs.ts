import { errorDetail } from "../i18n/errorMessage";
import { messageRef, type MessageRef } from "../i18n/translate";
import { calculateBalances } from "../domain/calculateBalances";
import type {
  DailyPortfolioValuationInput,
} from "../domain/calculateDailyPortfolioSnapshots";
import type { PositionSecurityMapping } from "../domain/calculateHoldingsValuation";
import type { LedgerEvent } from "../domain/ledger";
import { mapWithConcurrency } from "./mapWithConcurrency";
import { calculateOptionsValuation } from "../domain/options/calculateOptionsValuation";
import type { OptionMark } from "../domain/options/optionMarks";
import {
  isCalendarDate,
  type FxRate,
  type FxRateRequest,
  type SecurityQuote,
  type SecurityQuoteRequest,
} from "../domain/marketData";

export interface HistoricalFxSource {
  getFxRate(request: FxRateRequest): Promise<{ rate: FxRate }>;
}

export interface HistoricalQuoteSource {
  getSecurityQuote(request: SecurityQuoteRequest): Promise<{ quote: SecurityQuote }>;
}

export interface HistoricalValuationIssue {
  date: string;
  kind: "USD_CNY" | "HKD_CNY" | "SECURITY_PROFILE" | "SECURITY_QUOTE" | "OPTION_MARK";
  symbol?: string;
  message: string;
  detail?: MessageRef;
}

export type HistoricalValuationInputResult =
  | { status: "READY"; inputs: DailyPortfolioValuationInput[] }
  | {
      status: "UNAVAILABLE";
      issues: HistoricalValuationIssue[];
      /** Fully valued dates only, in date order; failed dates are omitted. */
      inputs: DailyPortfolioValuationInput[];
    };

export interface HistoricalValuationLoadOptions {
  /** Dates valued at the same time. Defaults to 6. */
  concurrency?: number;
  onProgress?: (completedDates: number, totalDates: number) => void;
  signal?: AbortSignal;
  /** Manual option marks (R1). Only used on dates with open option contracts. */
  optionMarks?: readonly OptionMark[];
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Market data unavailable.";
}

function errorRef(error: unknown): MessageRef {
  return error instanceof Error ? errorDetail(error) : messageRef("errors.history.marketDataUnavailable");
}

function validFxRate(
  rate: FxRate,
  baseCurrency: "USD" | "HKD",
  date: string,
): boolean {
  return (
    rate.kind === "FX_RATE" &&
    rate.pair.baseCurrency === baseCurrency &&
    rate.pair.quoteCurrency === "CNY" &&
    Number.isFinite(rate.rate) &&
    rate.rate > 0 &&
    isCalendarDate(rate.marketTimestamp.slice(0, 10)) &&
    Number.isFinite(Date.parse(rate.marketTimestamp)) &&
    rate.marketTimestamp.slice(0, 10) <= date
  );
}

function validQuote(
  quote: SecurityQuote,
  mapping: PositionSecurityMapping,
  date: string,
): boolean {
  return (
    quote.kind === "SECURITY_QUOTE" &&
    quote.security.symbol.toUpperCase() === mapping.security.symbol.toUpperCase() &&
    quote.security.exchange.toUpperCase() === mapping.security.exchange.toUpperCase() &&
    quote.security.currency === mapping.security.currency &&
    quote.security.assetType === mapping.security.assetType &&
    Number.isFinite(quote.price) &&
    quote.price > 0 &&
    isCalendarDate(quote.marketTimestamp.slice(0, 10)) &&
    Number.isFinite(Date.parse(quote.marketTimestamp)) &&
    quote.marketTimestamp.slice(0, 10) <= date
  );
}

export async function loadHistoricalValuationInputs(
  events: readonly LedgerEvent[],
  dates: readonly string[],
  securityProfiles: readonly PositionSecurityMapping[],
  fxSource: HistoricalFxSource,
  quoteSource: HistoricalQuoteSource,
  options: HistoricalValuationLoadOptions = {},
): Promise<HistoricalValuationInputResult> {
  const orderedDates = [...dates].sort((left, right) => left.localeCompare(right));
  const seenDates = new Set<string>();
  for (const date of orderedDates) {
    if (!isCalendarDate(date)) {
      throw new Error(`Historical valuation date ${date} is invalid.`);
    }
    if (seenDates.has(date)) {
      throw new Error(`Historical valuation date ${date} appears more than once.`);
    }
    seenDates.add(date);
  }

  const profileBySymbol = new Map(
    securityProfiles.map((profile) => [
      profile.positionSymbol.toUpperCase(),
      profile,
    ]),
  );
  let completedDates = 0;

  const perDate = await mapWithConcurrency(
    orderedDates,
    options.concurrency ?? 6,
    async (date) => {
      const result = await loadDate(date);
      completedDates += 1;
      options.onProgress?.(completedDates, orderedDates.length);
      return result;
    },
    options.signal,
  );

  const issues = perDate.flatMap((result) => result.issues);
  const inputs = perDate.flatMap((result) =>
    result.issues.length === 0 ? [result.input] : [],
  );
  return issues.length > 0
    ? { status: "UNAVAILABLE", issues, inputs }
    : { status: "READY", inputs };

  async function loadDate(date: string): Promise<{
    input: DailyPortfolioValuationInput;
    issues: HistoricalValuationIssue[];
  }> {
    const issues: HistoricalValuationIssue[] = [];
    const eventsThroughDate = events.filter((event) => event.occurredAt <= date);
    const balances = calculateBalances(eventsThroughDate);
    const mappings: PositionSecurityMapping[] = [];

    for (const position of balances.positions) {
      const profile = profileBySymbol.get(position.symbol.toUpperCase());
      if (profile) {
        mappings.push(profile);
      } else {
        issues.push({
          date,
          kind: "SECURITY_PROFILE",
          symbol: position.symbol,
          message: `Security profile for ${position.symbol} is missing on ${date}.`,
          detail: messageRef("errors.history.profileMissing", { symbol: position.symbol, date }),
        });
      }
    }

    // Underlyings of open options: their closes give intrinsic values. A
    // missing profile or close is not an issue by itself, only when an option
    // then has no mark at all.
    const optionUnderlyingMappings: PositionSecurityMapping[] = [];
    const mappedSymbols = new Set(mappings.map((mapping) => mapping.positionSymbol.toUpperCase()));
    for (const option of balances.optionPositions) {
      const symbol = option.contract.underlying.toUpperCase();
      const profile = profileBySymbol.get(symbol);
      if (profile && !mappedSymbols.has(symbol)) {
        mappedSymbols.add(symbol);
        optionUnderlyingMappings.push(profile);
      }
    }

    const rateRequests = [
      { baseCurrency: "USD" as const, kind: "USD_CNY" as const },
      ...(balances.hkdCash !== 0
        ? [{ baseCurrency: "HKD" as const, kind: "HKD_CNY" as const }]
        : []),
    ];
    const rateResults = await Promise.allSettled(
      rateRequests.map(({ baseCurrency }) =>
        fxSource.getFxRate({
          pair: { baseCurrency, quoteCurrency: "CNY" },
          date,
        }),
      ),
    );
    const quoteResults = await Promise.allSettled(
      mappings.map((mapping) =>
        quoteSource.getSecurityQuote({ security: mapping.security, date }),
      ),
    );
    const underlyingResults = await Promise.allSettled(
      optionUnderlyingMappings.map((mapping) =>
        quoteSource.getSecurityQuote({ security: mapping.security, date }),
      ),
    );
    let usdCnyRate: FxRate | undefined;
    let hkdCnyRate: FxRate | undefined;
    const securityQuotes: SecurityQuote[] = [];

    rateResults.forEach((result, index) => {
      const request = rateRequests[index];
      if (
        result.status === "rejected" ||
        !validFxRate(result.value.rate, request.baseCurrency, date)
      ) {
        issues.push({
          date,
          kind: request.kind,
          message:
            result.status === "rejected"
              ? errorMessage(result.reason)
              : `${request.baseCurrency}/CNY rate is invalid on ${date}.`,
          detail:
            result.status === "rejected"
              ? errorRef(result.reason)
              : messageRef("errors.history.rateInvalid", { base: request.baseCurrency, date }),
        });
        return;
      }

      if (request.baseCurrency === "USD") {
        usdCnyRate = result.value.rate;
      } else {
        hkdCnyRate = result.value.rate;
      }
    });

    quoteResults.forEach((result, index) => {
      const mapping = mappings[index];
      if (
        result.status === "rejected" ||
        !validQuote(result.value.quote, mapping, date)
      ) {
        issues.push({
          date,
          kind: "SECURITY_QUOTE",
          symbol: mapping.positionSymbol,
          message:
            result.status === "rejected"
              ? errorMessage(result.reason)
              : `Closing price for ${mapping.positionSymbol} is invalid on ${date}.`,
          detail:
            result.status === "rejected"
              ? errorRef(result.reason)
              : messageRef("errors.history.closeInvalid", { symbol: mapping.positionSymbol, date }),
        });
        return;
      }
      securityQuotes.push(result.value.quote);
    });

    const valuationMappings = [...mappings];
    underlyingResults.forEach((result, index) => {
      const mapping = optionUnderlyingMappings[index];
      if (result.status === "fulfilled" && validQuote(result.value.quote, mapping, date)) {
        valuationMappings.push(mapping);
        securityQuotes.push(result.value.quote);
      }
    });

    let optionMarks: OptionMark[] | undefined;
    if (balances.optionPositions.length > 0) {
      optionMarks = [...(options.optionMarks ?? [])];
      const optionsValuation = calculateOptionsValuation({
        optionPositions: balances.optionPositions,
        stockPositions: balances.positions,
        usdCash: balances.usdCash,
        date,
        ledger: eventsThroughDate,
        marks: optionMarks,
        securityMappings: valuationMappings,
        securityQuotes,
      });
      for (const position of optionsValuation.positions) {
        if (position.mark.source === "MISSING") {
          issues.push({
            date,
            kind: "OPTION_MARK",
            symbol: position.occSymbol,
            message: `No mark for option ${position.occSymbol} on ${date}.`,
          });
        }
      }
    }

    return {
      input: {
        date,
        securityMappings: valuationMappings,
        securityQuotes,
        usdCnyRate,
        hkdCnyRate,
        ...(optionMarks ? { optionMarks } : {}),
      },
      issues,
    };
  }
}
