import type { AutoSplitFailureCode, AutoSplitPreferences } from "./autoSplitPreferences";
import { AUTO_SPLIT_CHECK_INTERVAL_MS } from "./autoSplitPreferences";
import { calculateBalances } from "../domain/calculateBalances";
import type { PositionSecurityMapping } from "../domain/calculateHoldingsValuation";
import type { LedgerEvent } from "../domain/ledger";
import { isOptionEvent } from "../domain/ledger";
import { MarketDataProviderError, type SecurityIdentifier } from "../domain/marketData";
import {
  applyAutoSplitEvents,
  detectMissingSplits,
  isCleanSplitRatio,
  type AutoSplitCandidate,
  type ReportedSplit,
} from "../domain/splitCandidates";

/** A consecutive-close ratio within this relative distance of a clean split counts as a jump. */
export const SPLIT_PRICE_JUMP_TOLERANCE = 0.08;

export interface LoadedSplitChart {
  splits: readonly { date: string; numerator: number; denominator: number; rawRatio: string }[];
  closes: readonly { date: string; closeUsd: number }[];
}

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
  /** Settings "Check now" ignores the 180-day gap. A price refresh does not. */
  force: boolean;
  /**
   * Charts already downloaded for quotes. Jump checks and due checks use these
   * instead of calling the provider again.
   */
  loadedCharts?: ReadonlyMap<string, LoadedSplitChart>;
  /**
   * Held symbols whose already-loaded closes jumped by a clean split ratio
   * after the previous check. They are checked even inside the 180-day gap,
   * and only from `loadedCharts` — a missing chart does not start a request.
   */
  earlySymbols?: readonly string[];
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

/** True when the close-to-close move is within 8% of a clean split's price factor. */
export function priceJumpMatchesCleanSplit(previousClose: number, nextClose: number): boolean {
  if (!(previousClose > 0) || !(nextClose > 0)) return false;
  const observed = nextClose / previousClose;
  for (let newShares = 1; newShares <= 100; newShares += 1) {
    for (let oldShares = 1; oldShares <= 100; oldShares += 1) {
      if (!isCleanSplitRatio(newShares, oldShares)) continue;
      // 5:4 and closer are ordinary moves. 3:2 and wider is the smallest jump we treat as a split.
      if (Math.max(newShares, oldShares) / Math.min(newShares, oldShares) < 1.5) continue;
      const factor = oldShares / newShares;
      if (Math.abs(observed / factor - 1) <= SPLIT_PRICE_JUMP_TOLERANCE) return true;
    }
  }
  return false;
}

/**
 * Looks only at the closes it is given. `afterDate` limits the later close of
 * each pair, so a jump already covered by the last check does not fire again.
 */
export function consecutiveClosesSuggestSplit(
  closes: readonly { date: string; closeUsd: number }[],
  afterDate: string,
): boolean {
  for (let index = 1; index < closes.length; index += 1) {
    const later = closes[index];
    if (!later || later.date <= afterDate) continue;
    const previous = closes[index - 1];
    if (previous && priceJumpMatchesCleanSplit(previous.closeUsd, later.closeUsd)) return true;
  }
  return false;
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
  const openSymbols = new Set(
    calculateBalances(request.ledger).positions
      .filter((position) => position.quantity > 0)
      .map((position) => normalize(position.symbol)),
  );
  const symbols = [...openSymbols].sort();
  const early = new Set((request.earlySymbols ?? []).map(normalize));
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
    const scheduled = due(request.preferences, item.symbol, request.now, request.force);
    const jumped = early.has(item.symbol);
    if (!scheduled && !jumped) continue;
    const loaded = request.loadedCharts?.get(item.symbol);
    // A jump is only a reason to look at a chart this refresh already downloaded.
    if (!scheduled && !loaded) continue;
    attempted = true;
    checkedAt[item.symbol] = request.now.toISOString();
    try {
      const reported = loaded ? loaded.splits : await provider.getSplits(item.security);
      const priceByDate = loaded ? new Map(loaded.closes.map((close) => [close.date, close.closeUsd])) : undefined;
      const closes = [];
      for (const event of request.ledger) {
        if ((event.type !== "BUY" && event.type !== "SELL") || normalize(event.symbol) !== item.symbol) continue;
        let closeUsd: number | undefined;
        if (priceByDate) closeUsd = priceByDate.get(event.occurredAt);
        else {
          const price = await provider.getLatestOnOrBefore(item.security, event.occurredAt);
          if (price && price.date === event.occurredAt) closeUsd = price.closeUsd;
        }
        if (closeUsd && closeUsd > 0) closes.push({ symbol: item.spelling, date: event.occurredAt, closeUsd });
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
