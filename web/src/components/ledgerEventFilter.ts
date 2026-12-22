import type { Currency, LedgerEvent, LedgerEventType } from "../domain/ledger";

export const LEDGER_CATEGORIES = ["ALL", "STOCKS", "FX", "OPTIONS"] as const;
export type LedgerCategory = (typeof LEDGER_CATEGORIES)[number];

export const LEDGER_CURRENCY_FILTERS = ["ALL", "CNY", "USD", "HKD"] as const;
export type LedgerCurrencyFilter = (typeof LEDGER_CURRENCY_FILTERS)[number];

const STOCK_TYPES: ReadonlySet<LedgerEventType> = new Set([
  "BUY",
  "SELL",
  "IN_KIND_CONTRIBUTION",
  "STOCK_SPLIT",
]);

const FX_TYPES: ReadonlySet<LedgerEventType> = new Set([
  "FX_TO_USD",
  "FX_TO_CNY",
  "CNY_DEPOSIT",
  "CNY_WITHDRAWAL",
  "USD_DEPOSIT",
  "USD_WITHDRAWAL",
  "DIVIDEND",
  "INTEREST",
  "FEE",
]);

const OPTION_TYPES: ReadonlySet<LedgerEventType> = new Set([
  "OPTION_TRADE",
  "OPTION_EXPIRATION",
  "OPTION_EXERCISE",
  "OPTION_ASSIGNMENT",
]);

const CURRENCY_ORDER: readonly Currency[] = ["CNY", "USD", "HKD"];

export function eventMatchesCategory(event: LedgerEvent, category: LedgerCategory): boolean {
  switch (category) {
    case "ALL":
      return true;
    case "STOCKS":
      return STOCK_TYPES.has(event.type);
    case "FX":
      return FX_TYPES.has(event.type);
    case "OPTIONS":
      return OPTION_TYPES.has(event.type);
  }
}

/**
 * Currencies involved in an FX-category event. Dividends and fees store USD
 * amounts and have no `currency` field; legacy interest uses `amountUsd`.
 */
export function ledgerEventCurrencies(event: LedgerEvent): Currency[] {
  switch (event.type) {
    case "CNY_DEPOSIT":
    case "CNY_WITHDRAWAL":
      return ["CNY"];
    case "USD_DEPOSIT":
    case "USD_WITHDRAWAL":
    case "DIVIDEND":
    case "FEE":
      return ["USD"];
    case "INTEREST":
      return [event.currency ?? "USD"];
    case "FX_TO_USD":
    case "FX_TO_CNY":
      return ["CNY", "USD"];
    default:
      return [];
  }
}

export function eventMatchesCurrency(event: LedgerEvent, currency: LedgerCurrencyFilter): boolean {
  return currency === "ALL" || ledgerEventCurrencies(event).includes(currency);
}

/** Currencies present on FX-category events, in CNY / USD / HKD order. */
export function fxCurrencyOptions(events: readonly LedgerEvent[]): Currency[] {
  const present = new Set<Currency>();
  for (const event of events) {
    if (!eventMatchesCategory(event, "FX")) continue;
    for (const currency of ledgerEventCurrencies(event)) present.add(currency);
  }
  return CURRENCY_ORDER.filter((currency) => present.has(currency));
}

/** Ticker on stock events, or the option underlying. Empty when the event has neither. */
export function ledgerEventSymbol(event: LedgerEvent): string {
  if ("symbol" in event) return event.symbol;
  if ("underlying" in event) return event.underlying;
  return "";
}

export function ledgerFiltersActive(category: LedgerCategory, query: string, month: string): boolean {
  return category !== "ALL" || query.trim() !== "" || month !== "";
}

export interface LedgerSearchFields {
  typeLabel: string;
  description: string;
}

/** Case-insensitive haystack: date, note, symbol/underlying, type code, type label, description. */
export function ledgerEventSearchHaystack(event: LedgerEvent, fields: LedgerSearchFields): string {
  return [
    event.occurredAt,
    event.note ?? "",
    ledgerEventSymbol(event),
    event.type,
    fields.typeLabel,
    fields.description,
  ]
    .join(" ")
    .toLowerCase();
}

export function eventMatchesKeyword(haystack: string, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return needle === "" || haystack.includes(needle);
}

export function filterLedgerEvents(
  events: readonly LedgerEvent[],
  options: {
    category: LedgerCategory;
    query: string;
    month: string;
    currency?: LedgerCurrencyFilter;
    searchFields: (event: LedgerEvent) => LedgerSearchFields;
  },
): LedgerEvent[] {
  const currency = options.currency ?? "ALL";
  return events.filter((event) => {
    if (options.month && !event.occurredAt.startsWith(options.month)) return false;
    if (!eventMatchesCategory(event, options.category)) return false;
    if (options.category === "FX" && !eventMatchesCurrency(event, currency)) return false;
    return eventMatchesKeyword(ledgerEventSearchHaystack(event, options.searchFields(event)), options.query);
  });
}
