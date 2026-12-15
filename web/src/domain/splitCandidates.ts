import { AppError } from "./appError";
import { addStockSplitEvent } from "./addStockSplitEvent";
import { calculateBalances, type PortfolioBalances } from "./calculateBalances";
import type { MessageKey } from "../i18n/messages";
import type { LedgerEvent, StockSplit } from "./ledger";
import { isOptionEvent } from "./ledger";
import { isCalendarDate } from "./marketData";
import { isValidStockSplitRatio } from "./stockSplit";

/**
 * Turns Yahoo split rows into ledger `STOCK_SPLIT` events.
 *
 * A row is auto-applied only when its ratio is clean and every safety check
 * passes. Suspicious ratios, conflicts, rejected trials, accounting mismatches,
 * and trades that already look split-adjusted are returned for confirmation.
 * An open option on the underlying is a notice and is not posted. Splits
 * outside the holding window, with no shares, already recorded, or ignored
 * are skipped.
 *
 * Posted events keep the existing shape. The id is
 * `auto-split-<SYMBOL>-<YYYY-MM-DD>` and the note is English ledger data.
 * Backup schema is unchanged.
 */

/** N:1 and 1:N are treated as real splits only through this N. */
const MAX_ONE_SIDED_RATIO = 100;
/** Other whole-number ratios, such as 3:2, are clean only when the larger side is at most this. */
const MAX_SMALL_INTEGER_RATIO = 10;
/** A hand-entered split within this many days, at the same ratio, counts as already recorded. */
const NEARBY_SPLIT_DAYS = 5;
const VALUE_TOLERANCE = 1e-6;
/** How much closer a trade must be to the counterfactual price before it blocks auto-apply. */
const PRICE_MATCH_MARGIN = Math.log(1.25);
/** A counterfactual match looser than this is not called a split-adjusted price. */
const PRICE_MATCH_LIMIT = Math.log(1.4);

export interface ReportedSplit {
  symbol: string;
  /** Effective date, YYYY-MM-DD. */
  date: string;
  numerator: number;
  denominator: number;
  /** Source text such as "10:1" or "1281:1000". Display only. */
  rawRatio?: string;
}

export interface AsTradedClose {
  symbol: string;
  date: string;
  closeUsd: number;
}

export interface DetectMissingSplitsOptions {
  /** Check date, YYYY-MM-DD. Later split dates are ignored. */
  today: string;
  /** Account written onto auto-applied events. */
  accountId: string;
  /** Symbol/date pairs the user undid or dismissed. */
  ignored?: readonly { symbol: string; date: string }[];
  /**
   * As-traded closes for the price-basis check. A pre-split buy or sell
   * without a same-day close blocks auto-apply for that split.
   */
  closes?: readonly AsTradedClose[];
}

export interface IntegerSplitRatio {
  /** Lowest terms. */
  newShares: number;
  oldShares: number;
}

export interface SplitShareSnapshot {
  quantity: number;
  costUsd: number;
  usdCash: number;
  totalFeesUsd: number;
  realizedPnlUsd: number;
}

export interface AutoSplitCandidate {
  event: StockSplit;
  /** Shares and cash at the split instant, before the ratio is applied. */
  before: SplitShareSnapshot;
  /** Shares and cash at the split instant, after the ratio is applied. Cost matches `before`. */
  after: SplitShareSnapshot;
  /** True when the post-split quantity is not a whole number of shares. */
  fractionalShares: boolean;
}

export type SplitConfirmationReason =
  | "suspiciousRatio"
  | "ratioConflict"
  | "trialRejected"
  | "invariantMismatch"
  | "adjustedPriceBasis"
  | "splitDayOldPrice"
  | "missingClose";

export interface SplitConfirmation {
  symbol: string;
  date: string;
  rawRatio: string;
  /** Lowest terms when both sides are whole numbers and the ratio is a valid split. */
  newShares?: number;
  oldShares?: number;
  reason: SplitConfirmationReason;
  /** Ledger message key when a trial posting was rejected. */
  errorKey?: MessageKey;
  sharesBefore?: number;
  sharesAfter?: number;
}

export interface SplitNotice {
  symbol: string;
  date: string;
  rawRatio: string;
  newShares: number;
  oldShares: number;
  reason: "openOptions";
}

export type SplitSkipReason =
  | "beforeFirstRecord"
  | "afterToday"
  | "alreadyRecorded"
  | "nearbyRecorded"
  | "noPosition"
  | "ignored";

export interface SkippedSplit {
  symbol: string;
  date: string;
  rawRatio: string;
  reason: SplitSkipReason;
}

export interface RejectedSplitSymbol {
  symbol: string;
  reason: "invalidReportedSplit";
}

export interface SplitDetectionResult {
  auto: AutoSplitCandidate[];
  needsConfirmation: SplitConfirmation[];
  /** Clean splits that were not posted because the underlying still has open options. */
  notices: SplitNotice[];
  skipped: SkippedSplit[];
  /** A symbol in this list contributed no other rows. Its whole report was discarded. */
  rejectedSymbols: RejectedSplitSymbol[];
}

export interface SplitInstantValues {
  cnyCash: number;
  hkdCash: number;
  usdCash: number;
  totalFeesUsd: number;
  realizedPnlUsd: number;
  costUsd: number;
}

/**
 * Whole-number split ratio in lowest terms, or undefined when either side is
 * not a positive safe integer. 1:1 is returned; it is not a clean split.
 */
export function integerSplitRatio(numerator: number, denominator: number): IntegerSplitRatio | undefined {
  const newShares = wholeNumber(numerator);
  const oldShares = wholeNumber(denominator);
  if (newShares === undefined || oldShares === undefined) return undefined;
  const divisor = greatestCommonDivisor(newShares, oldShares);
  return { newShares: newShares / divisor, oldShares: oldShares / divisor };
}

/**
 * True for N:1 and 1:N with N from 2 through 100, and for other unequal
 * whole-number ratios whose larger side is at most 10 (3:2, 5:4, 5:2).
 * 1281:1000, 104:100, and 1998:1000 are not clean.
 */
export function isCleanSplitRatio(numerator: number, denominator: number): boolean {
  const reduced = integerSplitRatio(numerator, denominator);
  if (!reduced || !isValidStockSplitRatio(reduced.newShares, reduced.oldShares)) return false;
  const max = Math.max(reduced.newShares, reduced.oldShares);
  const min = Math.min(reduced.newShares, reduced.oldShares);
  if (min === 1 && max <= MAX_ONE_SIDED_RATIO) return true;
  return max <= MAX_SMALL_INTEGER_RATIO;
}

/** Cash, fees, realized P&L, and total cost at the split instant are unchanged. */
export function splitInstantIsPure(before: SplitInstantValues, after: SplitInstantValues): boolean {
  const fields: (keyof SplitInstantValues)[] = [
    "cnyCash", "hkdCash", "usdCash", "totalFeesUsd", "realizedPnlUsd", "costUsd",
  ];
  return fields.every((field) =>
    Number.isFinite(before[field]) && Number.isFinite(after[field]) &&
    Math.abs(before[field] - after[field]) <= VALUE_TOLERANCE);
}

export function buildAutoSplitEvent(input: {
  symbol: string;
  occurredAt: string;
  newShares: number;
  oldShares: number;
  accountId: string;
  checkedOn: string;
}): StockSplit {
  const symbol = input.symbol.trim();
  return {
    id: `auto-split-${symbol.toUpperCase()}-${input.occurredAt}`,
    occurredAt: input.occurredAt,
    accountId: input.accountId,
    type: "STOCK_SPLIT",
    symbol,
    newShares: input.newShares,
    oldShares: input.oldShares,
    note: `Auto-applied from Yahoo Finance split data on ${input.checkedOn}.`,
  };
}

/** Posts `splits` through the existing split rules. Does not mutate `events`. */
export function applyAutoSplitEvents(events: readonly LedgerEvent[], splits: readonly StockSplit[]): LedgerEvent[] {
  const ordered = [...splits].sort((a, b) =>
    a.occurredAt.localeCompare(b.occurredAt) || a.symbol.localeCompare(b.symbol) || a.id.localeCompare(b.id));
  return ordered.reduce((ledger, split) => addStockSplitEvent(ledger, split), [...events]);
}

export function detectMissingSplits(
  ledger: readonly LedgerEvent[],
  reported: readonly ReportedSplit[],
  options: DetectMissingSplitsOptions,
): SplitDetectionResult {
  if (!isCalendarDate(options.today)) throw new AppError("errors.split.invalidDate");
  if (options.accountId.trim() === "") throw new Error("Auto-split detection requires an account id.");

  const ignored = new Set((options.ignored ?? []).map((item) => `${normalizeSymbol(item.symbol)}:${item.date}`));
  const closes = indexCloses(options.closes);
  const result: SplitDetectionResult = {
    auto: [], needsConfirmation: [], notices: [], skipped: [], rejectedSymbols: [],
  };
  let working: readonly LedgerEvent[] = ledger;

  for (const [symbol, rows] of groupReported(reported)) {
    if (!rows.every(usableSplit) || new Set(rows.map((row) => row.date)).size !== rows.length) {
      result.rejectedSymbols.push({ symbol, reason: "invalidReportedSplit" });
      continue;
    }
    const spelled = ledgerSpelling(ledger, symbol);
    const first = firstRecordDate(ledger, symbol);
    const recorded = ledgerSplits(ledger, symbol);
    for (const row of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
      const rawRatio = rawRatioText(row);
      const reduced = integerSplitRatio(row.numerator, row.denominator);
      const clean = isCleanSplitRatio(row.numerator, row.denominator);
      const skip = (reason: SplitSkipReason) => {
        result.skipped.push({ symbol: spelled, date: row.date, rawRatio, reason });
      };
      if (row.date > options.today) {
        skip("afterToday");
        continue;
      }
      if (!first || row.date < first) {
        skip("beforeFirstRecord");
        continue;
      }
      const dismissed = ignored.has(`${symbol}:${row.date}`);
      const sameDay = recorded.find((split) => split.occurredAt === row.date);
      if (sameDay) {
        if (reduced && sameReducedRatio(sameDay, reduced)) skip("alreadyRecorded");
        else if (dismissed) skip("ignored");
        else confirm(result, spelled, row, rawRatio, reduced, "ratioConflict");
        continue;
      }
      const nearby = recorded.filter((split) => Math.abs(daysBetween(split.occurredAt, row.date)) <= NEARBY_SPLIT_DAYS);
      if (reduced && nearby.some((split) => sameReducedRatio(split, reduced))) {
        skip("nearbyRecorded");
        continue;
      }
      if (dismissed) {
        skip("ignored");
        continue;
      }
      if (clean && nearby.length > 0) {
        confirm(result, spelled, row, rawRatio, reduced, "ratioConflict");
        continue;
      }
      if (!clean || !reduced) {
        const held = sharesHeld(working, row.date, symbol);
        if (held === undefined || held <= 0) skip("noPosition");
        else confirm(result, spelled, row, rawRatio, reduced, "suspiciousRatio", held);
        continue;
      }
      if (hasOpenOption(working, row.date, symbol)) {
        result.notices.push({
          symbol: spelled, date: row.date, rawRatio, reason: "openOptions",
          newShares: reduced.newShares, oldShares: reduced.oldShares,
        });
        continue;
      }

      const event = buildAutoSplitEvent({
        symbol: spelled, occurredAt: row.date, newShares: reduced.newShares, oldShares: reduced.oldShares,
        accountId: options.accountId, checkedOn: options.today,
      });
      let next: LedgerEvent[];
      try {
        next = addStockSplitEvent(working, event);
      } catch (error) {
        const key = error instanceof AppError ? error.ref.key : undefined;
        if (key === "errors.split.noPosition") skip("noPosition");
        else if (key === "options.errors.splitWithOpenOptions") {
          result.notices.push({
            symbol: spelled, date: row.date, rawRatio, reason: "openOptions",
            newShares: reduced.newShares, oldShares: reduced.oldShares,
          });
        } else {
          confirm(result, spelled, row, rawRatio, reduced, "trialRejected", undefined, undefined, key);
        }
        continue;
      }

      const beforeBalances = calculateBalances(eventsBefore(working, row.date));
      const afterBalances = calculateBalances(instantEvents(next, event));
      const beforeValues = instantValues(beforeBalances, symbol);
      const afterValues = instantValues(afterBalances, symbol);
      const beforeFull = calculateBalances(working);
      const afterFull = calculateBalances(next);
      if (!beforeValues || !afterValues || !splitInstantIsPure(beforeValues, afterValues) ||
        !cashAndFeesUnchanged(beforeFull, afterFull)) {
        confirm(result, spelled, row, rawRatio, reduced, "invariantMismatch", beforeValues?.quantity, afterValues?.quantity);
        continue;
      }
      const priceProblem = tradePriceProblem(ledger, symbol, row.date, reduced.newShares / reduced.oldShares, rows, options.today, closes);
      if (priceProblem) {
        confirm(result, spelled, row, rawRatio, reduced, priceProblem, beforeValues.quantity, afterValues.quantity);
        continue;
      }

      working = next;
      result.auto.push({
        event,
        before: snapshot(beforeValues),
        after: snapshot(afterValues),
        fractionalShares: Math.abs(afterValues.quantity - Math.round(afterValues.quantity)) > VALUE_TOLERANCE,
      });
    }
  }

  result.auto.sort((a, b) =>
    a.event.occurredAt.localeCompare(b.event.occurredAt) ||
    a.event.symbol.localeCompare(b.event.symbol) ||
    a.event.id.localeCompare(b.event.id));
  return result;
}

interface InstantFigures extends SplitInstantValues {
  quantity: number;
}

function confirm(
  result: SplitDetectionResult,
  symbol: string,
  row: ReportedSplit,
  rawRatio: string,
  reduced: IntegerSplitRatio | undefined,
  reason: SplitConfirmationReason,
  sharesBefore?: number,
  sharesAfter?: number,
  errorKey?: MessageKey,
): void {
  const valid = reduced !== undefined && isValidStockSplitRatio(reduced.newShares, reduced.oldShares);
  result.needsConfirmation.push({
    symbol, date: row.date, rawRatio, reason,
    ...(valid ? { newShares: reduced.newShares, oldShares: reduced.oldShares } : {}),
    ...(errorKey ? { errorKey } : {}),
    ...(sharesBefore !== undefined ? { sharesBefore } : {}),
    ...(sharesAfter !== undefined ? { sharesAfter } : {}),
  });
}

function wholeNumber(value: number): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return undefined;
  const rounded = Math.round(value);
  if (!Number.isSafeInteger(rounded) || rounded <= 0 || Math.abs(value - rounded) > VALUE_TOLERANCE) return undefined;
  return rounded;
}

function greatestCommonDivisor(a: number, b: number): number {
  let x = a;
  let y = b;
  while (y !== 0) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x;
}

function normalizeSymbol(symbol: string): string {
  return symbol.trim().toUpperCase();
}

function referencedSymbol(event: LedgerEvent): string | undefined {
  if (isOptionEvent(event)) return event.underlying;
  if (event.type === "BUY" || event.type === "SELL" || event.type === "IN_KIND_CONTRIBUTION" ||
    event.type === "STOCK_SPLIT" || event.type === "DIVIDEND") return event.symbol;
  return undefined;
}

function groupReported(reported: readonly ReportedSplit[]): Map<string, ReportedSplit[]> {
  const groups = new Map<string, ReportedSplit[]>();
  for (const split of reported) {
    const symbol = typeof split.symbol === "string" ? normalizeSymbol(split.symbol) : "";
    const list = groups.get(symbol) ?? [];
    list.push(split);
    groups.set(symbol, list);
  }
  return new Map([...groups.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

function usableSplit(split: ReportedSplit): boolean {
  return typeof split.symbol === "string" && normalizeSymbol(split.symbol).length > 0 &&
    typeof split.date === "string" && isCalendarDate(split.date) &&
    typeof split.numerator === "number" && Number.isFinite(split.numerator) && split.numerator > 0 &&
    typeof split.denominator === "number" && Number.isFinite(split.denominator) && split.denominator > 0;
}

function rawRatioText(split: ReportedSplit): string {
  const text = split.rawRatio?.trim();
  return text ? text : `${split.numerator}:${split.denominator}`;
}

function ledgerSpelling(ledger: readonly LedgerEvent[], symbol: string): string {
  for (const event of ledger) {
    const raw = referencedSymbol(event);
    if (raw && normalizeSymbol(raw) === symbol) return raw.trim();
  }
  return symbol;
}

function firstRecordDate(ledger: readonly LedgerEvent[], symbol: string): string | undefined {
  let earliest: string | undefined;
  for (const event of ledger) {
    const raw = referencedSymbol(event);
    if (!raw || normalizeSymbol(raw) !== symbol) continue;
    if (!earliest || event.occurredAt < earliest) earliest = event.occurredAt;
  }
  return earliest;
}

function ledgerSplits(ledger: readonly LedgerEvent[], symbol: string): StockSplit[] {
  return ledger.filter((event): event is StockSplit =>
    event.type === "STOCK_SPLIT" && normalizeSymbol(event.symbol) === symbol);
}

function sameReducedRatio(split: StockSplit, reduced: IntegerSplitRatio): boolean {
  const recorded = integerSplitRatio(split.newShares, split.oldShares);
  return recorded?.newShares === reduced.newShares && recorded?.oldShares === reduced.oldShares;
}

function daysBetween(a: string, b: string): number {
  const utc = (iso: string) => {
    const [year, month, day] = iso.split("-").map(Number);
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((utc(a) - utc(b)) / 86_400_000);
}

function eventsBefore(events: readonly LedgerEvent[], date: string): LedgerEvent[] {
  return events.filter((event) => event.occurredAt < date);
}

function instantEvents(events: readonly LedgerEvent[], split: StockSplit): LedgerEvent[] {
  return events.filter((event) => event.occurredAt < split.occurredAt || event.id === split.id);
}

function positionQuantity(balances: PortfolioBalances, symbol: string): number | undefined {
  return balances.positions.find((position) => normalizeSymbol(position.symbol) === symbol)?.quantity;
}

function sharesHeld(events: readonly LedgerEvent[], date: string, symbol: string): number | undefined {
  return positionQuantity(calculateBalances(eventsBefore(events, date)), symbol);
}

function hasOpenOption(events: readonly LedgerEvent[], date: string, symbol: string): boolean {
  return calculateBalances(eventsBefore(events, date)).optionPositions.some((option) =>
    normalizeSymbol(option.contract.underlying) === symbol);
}

function instantValues(balances: PortfolioBalances, symbol: string): InstantFigures | undefined {
  const position = balances.positions.find((item) => normalizeSymbol(item.symbol) === symbol);
  if (!position) return undefined;
  return {
    quantity: position.quantity,
    costUsd: position.costUsd,
    cnyCash: balances.cnyCash,
    hkdCash: balances.hkdCash,
    usdCash: balances.usdCash,
    totalFeesUsd: balances.totalFeesUsd,
    realizedPnlUsd: balances.realizedPnlUsd,
  };
}

function snapshot(values: InstantFigures): SplitShareSnapshot {
  return {
    quantity: values.quantity,
    costUsd: values.costUsd,
    usdCash: values.usdCash,
    totalFeesUsd: values.totalFeesUsd,
    realizedPnlUsd: values.realizedPnlUsd,
  };
}

function cashAndFeesUnchanged(before: PortfolioBalances, after: PortfolioBalances): boolean {
  return Math.abs(before.cnyCash - after.cnyCash) <= VALUE_TOLERANCE &&
    Math.abs(before.hkdCash - after.hkdCash) <= VALUE_TOLERANCE &&
    Math.abs(before.usdCash - after.usdCash) <= VALUE_TOLERANCE &&
    Math.abs(before.totalFeesUsd - after.totalFeesUsd) <= VALUE_TOLERANCE;
}

function indexCloses(closes: readonly AsTradedClose[] | undefined): Map<string, number> {
  const index = new Map<string, number>();
  for (const close of closes ?? []) {
    if (typeof close.symbol !== "string" || typeof close.date !== "string" || !isCalendarDate(close.date)) continue;
    if (typeof close.closeUsd !== "number" || !Number.isFinite(close.closeUsd) || close.closeUsd <= 0) continue;
    index.set(`${normalizeSymbol(close.symbol)}:${close.date}`, close.closeUsd);
  }
  return index;
}

function cumulativeRatio(rows: readonly ReportedSplit[], afterDate: string, today: string): number {
  return rows.reduce((product, row) => {
    if (row.date > afterDate && row.date <= today && row.numerator > 0 && row.denominator > 0) {
      return product * (row.numerator / row.denominator);
    }
    return product;
  }, 1);
}

/**
 * Pre-split trades that match the split-adjusted price, and split-day trades
 * that still use the old price, are not safe to adjust again.
 */
function tradePriceProblem(
  ledger: readonly LedgerEvent[],
  symbol: string,
  splitDate: string,
  splitRatio: number,
  rows: readonly ReportedSplit[],
  today: string,
  closes: ReadonlyMap<string, number>,
): SplitConfirmationReason | undefined {
  const trades = ledger.filter((event) =>
    (event.type === "BUY" || event.type === "SELL") &&
    normalizeSymbol(event.symbol) === symbol && event.occurredAt <= splitDate);
  let missing = false;
  for (const trade of trades) {
    if (trade.type !== "BUY" && trade.type !== "SELL") continue;
    const close = closes.get(`${symbol}:${trade.occurredAt}`);
    if (close === undefined) {
      missing = true;
      continue;
    }
    if (trade.occurredAt < splitDate) {
      const ratio = cumulativeRatio(rows, trade.occurredAt, today);
      const adjusted = close / ratio;
      if (!Number.isFinite(ratio) || !Number.isFinite(adjusted) || adjusted <= 0) {
        missing = true;
        continue;
      }
      if (movesPrice(ratio) && closerTo(trade.priceUsd, close, adjusted)) return "adjustedPriceBasis";
    } else if (movesPrice(splitRatio) && closerTo(trade.priceUsd, close, close * splitRatio)) {
      return "splitDayOldPrice";
    }
  }
  return missing ? "missingClose" : undefined;
}

function movesPrice(ratio: number): boolean {
  return Number.isFinite(ratio) && ratio > 0 && Math.abs(Math.log(ratio)) >= Math.log(1.01);
}

function closerTo(price: number, actual: number, other: number): boolean {
  if (!(price > 0) || !(actual > 0) || !(other > 0) || !Number.isFinite(other)) return false;
  const gapActual = Math.abs(Math.log(price / actual));
  const gapOther = Math.abs(Math.log(price / other));
  return gapOther + PRICE_MATCH_MARGIN < gapActual && gapOther <= PRICE_MATCH_LIMIT;
}
