import { AppError } from "../domain/appError";
import { errorDetail } from "../i18n/errorMessage";
import type { MessageKey } from "../i18n/messages";
import { messageRef, type MessageRef } from "../i18n/translate";
import {
  isCalendarDate,
  type SecurityIdentifier,
} from "../domain/marketData";

export type BenchmarkSymbol = "IVV" | "QQQ";

const BENCHMARKS: readonly { symbol: BenchmarkSymbol; security: SecurityIdentifier }[] = [
  {
    symbol: "IVV",
    security: { symbol: "IVV", exchange: "NYSE ARCA", currency: "USD", assetType: "ETF" },
  },
  {
    symbol: "QQQ",
    security: { symbol: "QQQ", exchange: "NASDAQ", currency: "USD", assetType: "ETF" },
  },
];

export interface BenchmarkAdjustedObservation {
  security: SecurityIdentifier;
  date: string;
  adjustedCloseUsd?: number;
}

export interface BenchmarkAdjustedPriceSource {
  /** English display name, also stored with saved results. */
  readonly label?: string;
  /** Dictionary key for the display name, so it shows in the UI language. */
  readonly labelKey?: MessageKey;
  getLatestOnOrBefore(
    security: SecurityIdentifier,
    date: string,
  ): Promise<BenchmarkAdjustedObservation | undefined>;
}

export interface BenchmarkSeriesPoint {
  date: string;
  adjustedCloseUsd: number;
}

export type BenchmarkAdjustedReturn =
  | {
      status: "READY";
      symbol: BenchmarkSymbol;
      adjustedReturn: number;
      startCloseDate: string;
      endCloseDate: string;
      /** English source name (kept so results saved before i18n still display). */
      source: string;
      sourceRef?: MessageRef;
      /** Adjusted closes on or before each requested series date, same source as the return. */
      series?: BenchmarkSeriesPoint[];
    }
  | {
      status: "UNAVAILABLE";
      symbol: BenchmarkSymbol;
      /** English reason, kept for older saved results and logs. */
      reason: string;
      reasonRefs?: MessageRef[];
    };

function validAdjustedClose(
  observation: BenchmarkAdjustedObservation | undefined,
  security: SecurityIdentifier,
  requestedDate: string,
): observation is BenchmarkAdjustedObservation & { adjustedCloseUsd: number } {
  return Boolean(
    observation &&
    observation.security.symbol.toUpperCase() === security.symbol &&
    observation.security.exchange.toUpperCase() === security.exchange &&
    observation.security.currency === security.currency &&
    observation.security.assetType === security.assetType &&
    isCalendarDate(observation.date) &&
    observation.date <= requestedDate &&
    observation.adjustedCloseUsd !== undefined &&
    Number.isFinite(observation.adjustedCloseUsd) &&
    observation.adjustedCloseUsd > 0,
  );
}

export async function loadBenchmarkAdjustedReturns(
  startDate: string,
  endDate: string,
  source: BenchmarkAdjustedPriceSource,
  automaticSource?: BenchmarkAdjustedPriceSource | readonly BenchmarkAdjustedPriceSource[],
  seriesDates?: readonly string[],
): Promise<BenchmarkAdjustedReturn[]> {
  if (!isCalendarDate(startDate) || !isCalendarDate(endDate) || startDate >= endDate) {
    throw new Error("Benchmark comparison requires two ordered calendar dates.");
  }

  const alternatives = !automaticSource ? [] : "getLatestOnOrBefore" in automaticSource
    ? [automaticSource] : automaticSource;
  const candidates = [source, ...alternatives];

  return Promise.all(BENCHMARKS.map(async ({ symbol, security }) => {
    const failures: string[] = [];
    const failureRefs: MessageRef[] = [];
    for (const selected of candidates) {
      try {
        const [start, end] = await Promise.all([
          selected.getLatestOnOrBefore(security, startDate),
          selected.getLatestOnOrBefore(security, endDate),
        ]);
        // Retry the entire pair with the next source. Adjustment bases from
        // separate providers must never be combined in one return ratio.
        if (!validAdjustedClose(start, security, startDate) ||
          !validAdjustedClose(end, security, endDate)) {
          throw new AppError("errors.benchmark.missingCloses");
        }
        if (start.date >= end.date) {
          throw new AppError("errors.benchmark.sameClose");
        }
        const adjustedReturn = end.adjustedCloseUsd / start.adjustedCloseUsd - 1;
        if (!Number.isFinite(adjustedReturn)) {
          throw new AppError("errors.benchmark.invalidReturn");
        }
        const series = seriesDates
          ? await loadSeries(selected, security, seriesDates)
          : undefined;
        return {
          status: "READY" as const,
          symbol,
          adjustedReturn,
          startCloseDate: start.date,
          endCloseDate: end.date,
          source: selected.label ?? "Local imported adjusted closes",
          sourceRef: sourceLabelRef(selected),
          ...(series ? { series } : {}),
        };
      } catch (error) {
        failures.push(`${selected.label ?? "Local imported adjusted closes"}: ${
          error instanceof Error ? error.message : "Adjusted benchmark close unavailable."
        }`);
        failureRefs.push(messageRef("errors.benchmark.sourceFailure", {
          source: sourceLabelRef(selected),
          detail: error instanceof Error ? errorDetail(error) : messageRef("errors.benchmark.unavailable"),
        }));
      }
    }
    return {
      status: "UNAVAILABLE" as const,
      symbol,
      reason: failures.join(" "),
      reasonRefs: failureRefs,
    };
  }));
}

function sourceLabelRef(source: BenchmarkAdjustedPriceSource): MessageRef {
  if (source.labelKey) return messageRef(source.labelKey);
  if (source.label) return messageRef("dataSource.named", { name: source.label });
  return messageRef("dataSource.benchmark.imported");
}

async function loadSeries(
  source: BenchmarkAdjustedPriceSource,
  security: SecurityIdentifier,
  dates: readonly string[],
): Promise<BenchmarkSeriesPoint[] | undefined> {
  try {
    const observations = await Promise.all(
      dates.map((date) => source.getLatestOnOrBefore(security, date)),
    );
    const series: BenchmarkSeriesPoint[] = [];
    for (const [index, observation] of observations.entries()) {
      if (!validAdjustedClose(observation, security, dates[index])) return undefined;
      series.push({ date: dates[index], adjustedCloseUsd: observation.adjustedCloseUsd });
    }
    return series;
  } catch {
    // The headline return is still valid; only the comparison line is omitted.
    return undefined;
  }
}
