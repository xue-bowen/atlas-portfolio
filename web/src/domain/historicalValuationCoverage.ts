import type { MessageRef } from "../i18n/translate";
import type { LedgerEvent } from "./ledger";

export type ValuationIssueKind = "USD_CNY" | "HKD_CNY" | "SECURITY_PROFILE" | "SECURITY_QUOTE" | "OPTION_MARK";

export interface ValuationIssueLike {
  date: string;
  kind: ValuationIssueKind;
  symbol?: string;
  /** English text; also what results saved before i18n carry. */
  message: string;
  detail?: MessageRef;
}

export interface ValuationIssueGroup {
  kind: ValuationIssueKind;
  symbol?: string;
  dateCount: number;
  firstDate: string;
  lastDate: string;
  /** English text; also what results saved before i18n carry. */
  message: string;
  detail?: MessageRef;
}

/** Collapses per-date issues into one row per kind+symbol, worst first. */
export function groupValuationIssues(
  issues: readonly ValuationIssueLike[],
): ValuationIssueGroup[] {
  const groups = new Map<string, ValuationIssueGroup & { dates: Set<string> }>();
  for (const issue of issues) {
    const key = `${issue.kind}:${issue.symbol?.toUpperCase() ?? ""}`;
    const group = groups.get(key);
    if (!group) {
      groups.set(key, {
        kind: issue.kind,
        ...(issue.symbol ? { symbol: issue.symbol } : {}),
        dateCount: 1,
        firstDate: issue.date,
        lastDate: issue.date,
        message: issue.message,
        ...(issue.detail ? { detail: issue.detail } : {}),
        dates: new Set([issue.date]),
      });
      continue;
    }
    group.dates.add(issue.date);
    group.dateCount = group.dates.size;
    if (issue.date < group.firstDate) group.firstDate = issue.date;
    if (issue.date > group.lastDate) group.lastDate = issue.date;
  }
  return [...groups.values()]
    .map((group) => ({
      kind: group.kind,
      ...(group.symbol ? { symbol: group.symbol } : {}),
      dateCount: group.dateCount,
      firstDate: group.firstDate,
      lastDate: group.lastDate,
      message: group.message,
      ...(group.detail ? { detail: group.detail } : {}),
    }))
    .sort((left, right) =>
      right.dateCount - left.dateCount ||
      left.kind.localeCompare(right.kind) ||
      (left.symbol ?? "").localeCompare(right.symbol ?? ""));
}

const EXTERNAL_FLOW_TYPES = new Set<LedgerEvent["type"]>([
  "CNY_DEPOSIT",
  "CNY_WITHDRAWAL",
  "USD_DEPOSIT",
  "USD_WITHDRAWAL",
  "IN_KIND_CONTRIBUTION",
]);

/**
 * Picks the dates to plot when some could not be valued. A failed date
 * without external flows can be skipped (the TWR period simply spans it),
 * but a failed flow date breaks the series because its flow would be lost.
 * Returns the longest such run (latest on ties) with at least two dates.
 */
export function selectValuedDateRange(
  orderedDates: readonly string[],
  failedDates: ReadonlySet<string>,
  events: readonly LedgerEvent[],
): string[] {
  const flowDates = new Set(
    events.filter((event) => EXTERNAL_FLOW_TYPES.has(event.type)).map((event) => event.occurredAt),
  );
  const segments: string[][] = [];
  let current: string[] = [];
  for (const date of orderedDates) {
    if (!failedDates.has(date)) {
      current.push(date);
    } else if (flowDates.has(date)) {
      segments.push(current);
      current = [];
    }
  }
  segments.push(current);
  let best: string[] = [];
  for (const segment of segments) {
    if (segment.length >= 2 && segment.length >= best.length) best = segment;
  }
  return best;
}
