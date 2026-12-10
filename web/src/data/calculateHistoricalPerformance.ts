import { messageRef, type MessageRef } from "../i18n/translate";
import { calculateCnyPerformanceSeries, type CnyPerformancePoint } from "../domain/calculateCnyPerformanceSeries";
import { calculateDailyPortfolioSnapshots } from "../domain/calculateDailyPortfolioSnapshots";
import type { PositionSecurityMapping } from "../domain/calculateHoldingsValuation";
import { calculateUsdTwrSeries, type UsdTwrPoint } from "../domain/calculateUsdTwrSeries";
import {
  groupValuationIssues,
  selectValuedDateRange,
  type ValuationIssueGroup,
} from "../domain/historicalValuationCoverage";
import type { LedgerEvent } from "../domain/ledger";
import { selectUsdTwrSnapshotDates } from "../domain/selectUsdTwrSnapshotDates";
import type { BenchmarkAdjustedReturn } from "./loadBenchmarkAdjustedReturns";
import {
  loadHistoricalValuationInputs,
  type HistoricalFxSource,
  type HistoricalQuoteSource,
  type HistoricalValuationLoadOptions,
} from "./loadHistoricalValuationInputs";

export interface HistoricalPerformanceSources {
  fxSource: HistoricalFxSource;
  quoteSource: HistoricalQuoteSource;
  loadBenchmarks(
    startDate: string,
    endDate: string,
    seriesDates: readonly string[],
  ): Promise<BenchmarkAdjustedReturn[]>;
}

export interface HistoricalPerformanceCoverage {
  /** Valuation dates requested for the full ledger history. */
  requestedDateCount: number;
  /** Dates actually plotted. Equal to requestedDateCount when complete. */
  plottedDateCount: number;
  /** False when the plotted range starts after the first ledger date. */
  startsAtFirstDate: boolean;
  issueGroups: ValuationIssueGroup[];
}

export interface ReadyHistoricalPerformance {
  status: "READY";
  cumulativeReturn: number;
  startDate: string;
  endDate: string;
  snapshotCount: number;
  benchmarks: BenchmarkAdjustedReturn[];
  points: UsdTwrPoint[];
  cnyPoints: CnyPerformancePoint[];
  coverage: HistoricalPerformanceCoverage;
}

export type HistoricalPerformanceResult =
  | ReadyHistoricalPerformance
  | { status: "UNAVAILABLE"; reasons: MessageRef[]; issueGroups: ValuationIssueGroup[] };

export function historicalPerformanceEndDate(previousLocalDate: string, completedUsCloseDate: string): string {
  return [previousLocalDate, completedUsCloseDate].sort()[0];
}

export async function calculateHistoricalPerformance(
  ledger: readonly LedgerEvent[],
  profiles: readonly PositionSecurityMapping[],
  endingDate: string,
  sources: HistoricalPerformanceSources,
  options: HistoricalValuationLoadOptions = {},
): Promise<HistoricalPerformanceResult> {
  const dates = selectUsdTwrSnapshotDates(ledger, endingDate);
  if (dates.length < 2) {
    return {
      status: "UNAVAILABLE",
      reasons: [messageRef("errors.history.needsClose")],
      issueGroups: [],
    };
  }

  const loaded = await loadHistoricalValuationInputs(
    ledger,
    dates,
    profiles,
    sources.fxSource,
    sources.quoteSource,
    options,
  );
  options.signal?.throwIfAborted();

  const issueGroups = loaded.status === "UNAVAILABLE" ? groupValuationIssues(loaded.issues) : [];
  let inputs = loaded.inputs;
  if (loaded.status === "UNAVAILABLE") {
    const failed = new Set(loaded.issues.map((issue) => issue.date));
    const plotted = new Set(selectValuedDateRange(dates, failed, ledger));
    inputs = inputs.filter((input) => plotted.has(input.date));
    if (inputs.length < 2) {
      return {
        status: "UNAVAILABLE",
        reasons: issueGroups.map((group) =>
          group.detail ?? messageRef("dataSource.named", { name: group.message })),
        issueGroups,
      };
    }
  }

  const snapshots = calculateDailyPortfolioSnapshots(ledger, inputs);
  const points = calculateUsdTwrSeries(snapshots);
  const cnyPoints = calculateCnyPerformanceSeries(snapshots);
  const startDate = points[0].date;
  const endDate = points.at(-1)!.date;
  const benchmarks = await sources.loadBenchmarks(
    startDate,
    endDate,
    points.map((point) => point.date),
  );
  options.signal?.throwIfAborted();

  return {
    status: "READY",
    cumulativeReturn: points.at(-1)!.cumulativeReturn,
    startDate,
    endDate,
    snapshotCount: points.length,
    benchmarks,
    points,
    cnyPoints,
    coverage: {
      requestedDateCount: dates.length,
      plottedDateCount: points.length,
      startsAtFirstDate: startDate === dates[0],
      issueGroups,
    },
  };
}
