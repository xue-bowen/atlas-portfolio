import type { AutoSplitFailureCode, AutoSplitPreferences } from "./autoSplitPreferences";
import { AUTO_SPLIT_CHECK_INTERVAL_MS } from "./autoSplitPreferences";
import type { PositionSecurityMapping } from "../domain/calculateHoldingsValuation";
import type { LedgerEvent } from "../domain/ledger";
import { isOptionEvent } from "../domain/ledger";
import { MarketDataProviderError, type SecurityIdentifier } from "../domain/marketData";
import {
  applyAutoSplitEvents,
  detectMissingSplits,
  type AutoSplitCandidate,
  type ReportedSplit,
} from "../domain/splitCandidates";

export interface SplitChartSource {
  getSplits(security: SecurityIdentifier): Promise<readonly {
    date: string;
    numerator: number;
    denominator: number;
    rawRatio: string;
  }[]>;
  getLatestOnOrBefore(security: SecurityIdentifier, date: string): Promise<{ date: string; closeUsd: number } | undefined>;
}

export interface AutoSplitCheckRequest {
  ledger: readonly LedgerEvent[];
  profiles: readonly PositionSecurityMapping[];
  /** Absent when the Yahoo bridge is not configured. No network call is made. */
  provider?: SplitChartSource;
  preferences: AutoSplitPreferences;
  now: Date;
  /** Manual refresh checks every mapped symbol, ignoring the 12-hour gap. */
  force: boolean;
  accountId: string;
}

export interface AutoSplitCheckOutcome {
  preferences: AutoSplitPreferences;
  ledger: LedgerEvent[];
  applied: AutoSplitCandidate[];
}

const newYorkDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
});

export function autoSplitCheckDate(now: Date): string {
  return newYorkDate.format(now);
}

function normalize(symbol: string): string {
  return symbol.trim().toUpperCase();
}

function referencedSymbol(event: LedgerEvent): string | undefined {
  if (isOptionEvent(event)) return event.underlying;
  if (event.type === "BUY" || event.type === "SELL" || event.type === "IN_KIND_CONTRIBUTION" ||
    event.type === "STOCK_SPLIT" || event.type === "DIVIDEND") return event.symbol;
  return undefined;
}

function ledgerSpelling(ledger: readonly LedgerEvent[], symbol: string): string {
  for (const event of ledger) {
    const raw = referencedSymbol(event);
    if (raw && normalize(raw) === symbol) return raw.trim();
  }
  return symbol;
}

function isUsListing(security: SecurityIdentifier): boolean {
  return security.currency === "USD" && (security.assetType === "STOCK" || security.assetType === "ETF");
}

function due(preferences: AutoSplitPreferences, symbol: string, now: Date, force: boolean): boolean {
  if (force) return true;
  const at = preferences.checkedAt[symbol];
  if (!at) return true;
  const then = Date.parse(at);
  return !Number.isFinite(then) || now.getTime() - then >= AUTO_SPLIT_CHECK_INTERVAL_MS;
}

function failureCode(error: unknown): AutoSplitFailureCode {
  if (error instanceof MarketDataProviderError &&
    (error.code === "NOT_SUPPORTED" || error.code === "AUTHENTICATION_ERROR" || error.code === "RATE_LIMITED" ||
      error.code === "DAILY_BUDGET_EXCEEDED" || error.code === "NETWORK_ERROR" || error.code === "INVALID_RESPONSE")) {
    return error.code;
  }
  return "UNKNOWN_ERROR";
}

/**
 * Reads Yahoo splits for mapped US symbols and posts only the rows the detector
 * already cleared. A provider failure writes nothing for that symbol and keeps
 * its previous notices. Quotes are not refreshed here.
 */
export async function checkAutoSplits(request: AutoSplitCheckRequest): Promise<AutoSplitCheckOutcome> {
  const symbols = [...new Set(request.ledger.flatMap((event) => {
    const raw = referencedSymbol(event);
    return raw ? [normalize(raw)] : [];
  }))].sort();
  const unmapped: string[] = [];
  const mapped: { symbol: string; spelling: string; security: SecurityIdentifier }[] = [];
  for (const symbol of symbols) {
    const profile = request.profiles.find((item) => normalize(item.positionSymbol) === symbol);
    if (!profile || !isUsListing(profile.security)) unmapped.push(symbol);
    else mapped.push({ symbol, spelling: ledgerSpelling(request.ledger, symbol), security: profile.security });
  }

  if (!request.preferences.enabled || !request.provider) {
    return {
      preferences: { ...request.preferences, unmappedSymbols: unmapped },
      ledger: [...request.ledger],
      applied: [],
    };
  }

  let working = [...request.ledger];
  const applied: AutoSplitCandidate[] = [];
  const checkedAt = { ...request.preferences.checkedAt };
  let confirmations = [...request.preferences.pendingConfirmations];
  let notices = [...request.preferences.pendingNotices];
  let failure: AutoSplitFailureCode | undefined;
  let attempted = false;
  const today = autoSplitCheckDate(request.now);
  const provider = request.provider;

  for (const item of mapped) {
    if (!due(request.preferences, item.symbol, request.now, request.force)) continue;
    attempted = true;
    checkedAt[item.symbol] = request.now.toISOString();
    try {
      const reported = await provider.getSplits(item.security);
      const closes = [];
      for (const event of request.ledger) {
        if ((event.type !== "BUY" && event.type !== "SELL") || normalize(event.symbol) !== item.symbol) continue;
        const price = await provider.getLatestOnOrBefore(item.security, event.occurredAt);
        if (price && price.date === event.occurredAt && price.closeUsd > 0) {
          closes.push({ symbol: item.spelling, date: price.date, closeUsd: price.closeUsd });
        }
      }
      const rows: ReportedSplit[] = reported.map((split) => ({
        symbol: item.spelling,
        date: split.date,
        numerator: split.numerator,
        denominator: split.denominator,
        rawRatio: split.rawRatio,
      }));
      const detection = detectMissingSplits(working, rows, {
        today,
        accountId: request.accountId,
        ignored: request.preferences.ignored,
        closes,
      });
      if (detection.rejectedSymbols.length > 0) {
        failure = "INVALID_RESPONSE";
        continue;
      }
      if (detection.auto.length > 0) {
        working = applyAutoSplitEvents(working, detection.auto.map((candidate) => candidate.event));
        applied.push(...detection.auto);
      }
      confirmations = [
        ...confirmations.filter((row) => normalize(row.symbol) !== item.symbol),
        ...detection.needsConfirmation,
      ];
      notices = [
        ...notices.filter((row) => normalize(row.symbol) !== item.symbol),
        ...detection.notices,
      ];
    } catch (error) {
      failure = failureCode(error);
    }
  }

  const preferences: AutoSplitPreferences = {
    ...request.preferences,
    unmappedSymbols: unmapped,
    checkedAt,
    pendingConfirmations: confirmations,
    pendingNotices: notices,
    ...(attempted ? { lastCheckedAt: request.now.toISOString() } : {}),
  };
  if (failure) preferences.lastFailure = { at: request.now.toISOString(), code: failure };
  else if (attempted) delete preferences.lastFailure;
  return { ledger: working, applied, preferences };
}
