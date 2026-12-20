import type { LedgerEvent } from "./ledger";
import { isCalendarDate } from "./marketData";

const EXTERNAL_FLOW_TYPES = new Set<LedgerEvent["type"]>([
  "CNY_DEPOSIT",
  "CNY_WITHDRAWAL",
  "USD_DEPOSIT",
  "USD_WITHDRAWAL",
  "IN_KIND_CONTRIBUTION",
]);

function utcDate(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Fridays (US week-end closes) strictly after `from` and on or before `to`. */
export function weeklyCloseDates(from: string, to: string): string[] {
  const dates: string[] = [];
  const cursor = utcDate(from);
  cursor.setUTCDate(cursor.getUTCDate() + ((5 - cursor.getUTCDay() + 7) % 7 || 7));
  while (isoDate(cursor) <= to) {
    dates.push(isoDate(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 7);
  }
  return dates;
}

/**
 * Valuation dates for historical performance: the first ledger date, every
 * external-flow date (TWR must split periods there), one close per week, and
 * the latest completed close. Trades and internal cash moves do not change
 * time-weighted return, so they do not need their own valuation.
 */
export function selectUsdTwrSnapshotDates(
  events: readonly LedgerEvent[],
  latestCompletedDate: string,
): string[] {
  if (!isCalendarDate(latestCompletedDate)) {
    throw new Error("Latest completed close date is invalid.");
  }

  const eligibleEvents = events.filter((event) => {
    if (!isCalendarDate(event.occurredAt)) {
      throw new Error(`Ledger event ${event.id} date is invalid.`);
    }
    return event.occurredAt <= latestCompletedDate;
  });

  if (eligibleEvents.length === 0) {
    return [];
  }

  const firstDate = eligibleEvents
    .map((event) => event.occurredAt)
    .reduce((left, right) => (left < right ? left : right));
  const flowDates = eligibleEvents
    .filter((event) => EXTERNAL_FLOW_TYPES.has(event.type))
    .map((event) => event.occurredAt);

  return [
    ...new Set([
      firstDate,
      ...flowDates,
      ...weeklyCloseDates(firstDate, latestCompletedDate),
      latestCompletedDate,
    ]),
  ].sort((left, right) => left.localeCompare(right));
}
