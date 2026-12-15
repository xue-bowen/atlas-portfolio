import { isCalendarDate } from "../domain/marketData";
import type { SplitConfirmation, SplitConfirmationReason, SplitNotice } from "../domain/splitCandidates";

/** Browser-only. This is not part of the ledger or of backup schema v3/v4. */
export const AUTO_SPLIT_STORAGE_KEY = "atlas-portfolio.auto-splits.v1";
/** Scheduled split check. A price jump in an already-fetched quote can run sooner. */
export const AUTO_SPLIT_CHECK_INTERVAL_MS = 180 * 24 * 60 * 60 * 1000;

export const AUTO_SPLIT_FAILURE_CODES = [
  "NOT_SUPPORTED",
  "AUTHENTICATION_ERROR",
  "RATE_LIMITED",
  "DAILY_BUDGET_EXCEEDED",
  "NETWORK_ERROR",
  "INVALID_RESPONSE",
  "UNKNOWN_ERROR",
] as const;

export type AutoSplitFailureCode = (typeof AUTO_SPLIT_FAILURE_CODES)[number];

export interface IgnoredSplit {
  symbol: string;
  date: string;
}

export interface AutoSplitPreferences {
  /** Missing storage means on. */
  enabled: boolean;
  /** ISO time of the last attempt, whether or not it changed the ledger. */
  lastCheckedAt?: string;
  lastFailure?: { at: string; code: AutoSplitFailureCode };
  /** Uppercase symbol → ISO time of the last attempt. */
  checkedAt: Record<string, string>;
  ignored: IgnoredSplit[];
  pendingConfirmations: SplitConfirmation[];
  pendingNotices: SplitNotice[];
  /** Ledger symbols with no US stock/ETF profile. */
  unmappedSymbols: string[];
}

const CONFIRMATION_REASONS = new Set<SplitConfirmationReason>([
  "suspiciousRatio",
  "ratioConflict",
  "trialRejected",
  "invariantMismatch",
  "adjustedPriceBasis",
  "splitDayOldPrice",
  "missingClose",
]);

export function defaultAutoSplitPreferences(): AutoSplitPreferences {
  return {
    enabled: true,
    checkedAt: {},
    ignored: [],
    pendingConfirmations: [],
    pendingNotices: [],
    unmappedSymbols: [],
  };
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function symbolOf(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const symbol = value.trim().toUpperCase();
  return /^[A-Z][A-Z0-9.-]{0,19}$/.test(symbol) ? symbol : undefined;
}

function isoTime(value: unknown): string | undefined {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return undefined;
  return value;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function ignoredEntry(value: unknown): IgnoredSplit | undefined {
  if (!record(value)) return undefined;
  const symbol = symbolOf(value.symbol);
  if (!symbol || typeof value.date !== "string" || !isCalendarDate(value.date)) return undefined;
  return { symbol, date: value.date };
}

function confirmationEntry(value: unknown): SplitConfirmation | undefined {
  if (!record(value)) return undefined;
  const symbol = symbolOf(value.symbol);
  if (!symbol || typeof value.date !== "string" || !isCalendarDate(value.date)) return undefined;
  if (typeof value.rawRatio !== "string" || !value.rawRatio.trim()) return undefined;
  if (typeof value.reason !== "string" || !CONFIRMATION_REASONS.has(value.reason as SplitConfirmationReason)) return undefined;
  const shares = finiteNumber(value.newShares);
  const oldShares = finiteNumber(value.oldShares);
  const sharesBefore = finiteNumber(value.sharesBefore);
  const sharesAfter = finiteNumber(value.sharesAfter);
  return {
    symbol,
    date: value.date,
    rawRatio: value.rawRatio.trim(),
    reason: value.reason as SplitConfirmationReason,
    ...(shares !== undefined && oldShares !== undefined && shares > 0 && oldShares > 0
      ? { newShares: shares, oldShares }
      : {}),
    ...(typeof value.errorKey === "string" ? { errorKey: value.errorKey as SplitConfirmation["errorKey"] } : {}),
    ...(sharesBefore !== undefined ? { sharesBefore } : {}),
    ...(sharesAfter !== undefined ? { sharesAfter } : {}),
  };
}

function noticeEntry(value: unknown): SplitNotice | undefined {
  if (!record(value)) return undefined;
  const symbol = symbolOf(value.symbol);
  const newShares = finiteNumber(value.newShares);
  const oldShares = finiteNumber(value.oldShares);
  if (!symbol || typeof value.date !== "string" || !isCalendarDate(value.date)) return undefined;
  if (typeof value.rawRatio !== "string" || !value.rawRatio.trim()) return undefined;
  if (value.reason !== "openOptions" || newShares === undefined || oldShares === undefined) return undefined;
  return { symbol, date: value.date, rawRatio: value.rawRatio.trim(), newShares, oldShares, reason: "openOptions" };
}

export function loadAutoSplitPreferences(storage: Pick<Storage, "getItem"> = window.localStorage): AutoSplitPreferences {
  try {
    const raw = storage.getItem(AUTO_SPLIT_STORAGE_KEY);
    if (!raw) return defaultAutoSplitPreferences();
    const parsed: unknown = JSON.parse(raw);
    if (!record(parsed)) return defaultAutoSplitPreferences();
    const checkedAt: Record<string, string> = {};
    if (record(parsed.checkedAt)) {
      for (const [key, value] of Object.entries(parsed.checkedAt)) {
        const symbol = symbolOf(key);
        const at = isoTime(value);
        if (symbol && at) checkedAt[symbol] = at;
      }
    }
    const lastFailure = record(parsed.lastFailure) &&
      isoTime(parsed.lastFailure.at) &&
      typeof parsed.lastFailure.code === "string" &&
      (AUTO_SPLIT_FAILURE_CODES as readonly string[]).includes(parsed.lastFailure.code)
      ? { at: parsed.lastFailure.at as string, code: parsed.lastFailure.code as AutoSplitFailureCode }
      : undefined;
    return {
      enabled: parsed.enabled !== false,
      ...(isoTime(parsed.lastCheckedAt) ? { lastCheckedAt: parsed.lastCheckedAt as string } : {}),
      ...(lastFailure ? { lastFailure } : {}),
      checkedAt,
      ignored: Array.isArray(parsed.ignored) ? parsed.ignored.flatMap((item) => {
        const entry = ignoredEntry(item);
        return entry ? [entry] : [];
      }) : [],
      pendingConfirmations: Array.isArray(parsed.pendingConfirmations) ? parsed.pendingConfirmations.flatMap((item) => {
        const entry = confirmationEntry(item);
        return entry ? [entry] : [];
      }) : [],
      pendingNotices: Array.isArray(parsed.pendingNotices) ? parsed.pendingNotices.flatMap((item) => {
        const entry = noticeEntry(item);
        return entry ? [entry] : [];
      }) : [],
      unmappedSymbols: Array.isArray(parsed.unmappedSymbols) ? parsed.unmappedSymbols.flatMap((item) => {
        const symbol = symbolOf(item);
        return symbol ? [symbol] : [];
      }) : [],
    };
  } catch {
    return defaultAutoSplitPreferences();
  }
}

export function saveAutoSplitPreferences(
  preferences: AutoSplitPreferences,
  storage: StorageLike = window.localStorage,
): void {
  storage.setItem(AUTO_SPLIT_STORAGE_KEY, JSON.stringify(preferences));
}

export function setAutoSplitEnabled(preferences: AutoSplitPreferences, enabled: boolean): AutoSplitPreferences {
  return { ...preferences, enabled };
}

/** Drop a dismissed row and remember the symbol/date so a later check will not post it. */
export function ignoreAutoSplit(preferences: AutoSplitPreferences, symbol: string, date: string): AutoSplitPreferences {
  const normalized = symbol.trim().toUpperCase();
  const ignored = preferences.ignored.some((item) => item.symbol === normalized && item.date === date)
    ? preferences.ignored
    : [...preferences.ignored, { symbol: normalized, date }];
  return {
    ...preferences,
    ignored,
    pendingConfirmations: preferences.pendingConfirmations.filter((item) => item.symbol !== normalized || item.date !== date),
    pendingNotices: preferences.pendingNotices.filter((item) => item.symbol !== normalized || item.date !== date),
  };
}

/** Forget an ignore and allow the next check to see that symbol again. */
export function restoreAutoSplit(preferences: AutoSplitPreferences, symbol: string, date: string): AutoSplitPreferences {
  const normalized = symbol.trim().toUpperCase();
  const checkedAt = { ...preferences.checkedAt };
  delete checkedAt[normalized];
  return {
    ...preferences,
    checkedAt,
    ignored: preferences.ignored.filter((item) => item.symbol !== normalized || item.date !== date),
  };
}
