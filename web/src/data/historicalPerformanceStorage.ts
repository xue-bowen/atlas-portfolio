import type { PositionSecurityMapping } from "../domain/calculateHoldingsValuation";
import type { LedgerEvent } from "../domain/ledger";
import { marksForLedger, type OptionMark } from "../domain/options/optionMarks";
import type { ReadyHistoricalPerformance } from "./calculateHistoricalPerformance";

/**
 * Last successful history calculation, kept separately from the ledger so the
 * ledger database and backup format are untouched. Derived data only: it can
 * be deleted at any time and is rebuilt by recalculating.
 */
export const HISTORICAL_PERFORMANCE_STORAGE_KEY = "atlas-portfolio.historical-performance.v1";

export interface StoredHistoricalPerformance {
  version: 1;
  inputHash: string;
  savedAt: string;
  result: ReadyHistoricalPerformance;
}

/** cyrb53: a fast, non-cryptographic 53-bit string hash. */
function cyrb53(value: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * Identifies the inputs a result was calculated from (ledger, profiles, end
 * date, and option marks for contracts in the ledger). Without option marks
 * the hash is the same as before options existed, so saved results stay current.
 */
export function historicalPerformanceInputHash(
  ledger: readonly LedgerEvent[],
  profiles: readonly PositionSecurityMapping[],
  endingDate: string,
  optionMarks: readonly OptionMark[] = [],
): string {
  const marks = marksForLedger(ledger, optionMarks);
  return cyrb53(
    JSON.stringify(
      marks.length > 0 ? { ledger, profiles, endingDate, optionMarks: marks } : { ledger, profiles, endingDate },
    ),
  );
}

function isStored(value: unknown): value is StoredHistoricalPerformance {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  const result = record.result as Record<string, unknown> | undefined;
  return (
    record.version === 1 &&
    typeof record.inputHash === "string" &&
    typeof record.savedAt === "string" &&
    typeof result === "object" && result !== null &&
    result.status === "READY" &&
    Array.isArray(result.points) && result.points.length >= 2 &&
    Array.isArray(result.cnyPoints) &&
    Array.isArray(result.benchmarks) &&
    typeof result.coverage === "object" && result.coverage !== null
  );
}

export function loadStoredHistoricalPerformance(
  storage: Pick<Storage, "getItem"> = window.localStorage,
): StoredHistoricalPerformance | undefined {
  try {
    const raw = storage.getItem(HISTORICAL_PERFORMANCE_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed: unknown = JSON.parse(raw);
    return isStored(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function saveStoredHistoricalPerformance(
  record: StoredHistoricalPerformance,
  storage: Pick<Storage, "setItem"> = window.localStorage,
): boolean {
  try {
    storage.setItem(HISTORICAL_PERFORMANCE_STORAGE_KEY, JSON.stringify(record));
    return true;
  } catch {
    // Quota or privacy mode: the chart still works for this session.
    return false;
  }
}
