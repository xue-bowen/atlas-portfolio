import type { PositionSecurityMapping } from "../domain/calculateHoldingsValuation";
import type { LedgerEvent } from "../domain/ledger";
import { mapWithConcurrency } from "./mapWithConcurrency";
import type { YahooSecurityLookupResult } from "./yahooSecurityLookup";

const LOOKUP_CONCURRENCY = 3;

export function historicalPositionSymbolsFromLedger(
  ledger: readonly LedgerEvent[],
): string[] {
  return [
    ...new Set(
      ledger.flatMap((event) =>
        event.type === "BUY" ||
        event.type === "SELL" ||
        event.type === "IN_KIND_CONTRIBUTION"
          ? [event.symbol.trim().toUpperCase()]
          : [],
      ),
    ),
  ].filter(Boolean);
}

export function unmappedPositionSymbols(
  symbols: readonly string[],
  profiles: readonly PositionSecurityMapping[],
): string[] {
  const mapped = new Set(profiles.map((profile) => profile.positionSymbol.toUpperCase()));
  return [...new Set(symbols.map((symbol) => symbol.trim().toUpperCase()).filter(Boolean))]
    .filter((symbol) => !mapped.has(symbol));
}

/** Unmapped symbols that this session has not already auto-checked. */
export function unattemptedUnmappedSymbols(
  symbols: readonly string[],
  profiles: readonly PositionSecurityMapping[],
  attempted: ReadonlySet<string>,
): string[] {
  return unmappedPositionSymbols(symbols, profiles).filter((symbol) => !attempted.has(symbol));
}

export function mergeLookedUpProfiles(
  existing: readonly PositionSecurityMapping[],
  additions: readonly PositionSecurityMapping[],
): PositionSecurityMapping[] {
  const next = [...existing];
  const mapped = new Set(existing.map((profile) => profile.positionSymbol.toUpperCase()));
  for (const addition of additions) {
    const symbol = addition.positionSymbol.toUpperCase();
    if (mapped.has(symbol)) continue;
    mapped.add(symbol);
    next.push(addition);
  }
  return next;
}

/**
 * Looks up unmapped tickers and returns only successful supported mappings.
 * Failures never throw: callers keep the existing registry and continue.
 */
export async function lookupUnmappedSecurityProfiles(
  symbols: readonly string[],
  existingProfiles: readonly PositionSecurityMapping[],
  lookup: (symbol: string) => Promise<YahooSecurityLookupResult>,
): Promise<PositionSecurityMapping[]> {
  const pending = unmappedPositionSymbols(symbols, existingProfiles);
  if (pending.length === 0) return [];

  const results = await mapWithConcurrency(pending, LOOKUP_CONCURRENCY, async (symbol) => {
    try {
      return { symbol, result: await lookup(symbol) };
    } catch {
      return { symbol, result: { status: "unavailable", reason: "NETWORK" } as const };
    }
  });

  return results.flatMap(({ symbol, result }) =>
    result.status === "mapped"
      ? [{ positionSymbol: symbol, security: { ...result.mapping.security, symbol } }]
      : [],
  );
}
