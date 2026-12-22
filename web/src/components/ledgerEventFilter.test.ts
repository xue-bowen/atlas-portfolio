import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../domain/ledger";
import {
  eventMatchesCategory,
  eventMatchesCurrency,
  eventMatchesKeyword,
  filterLedgerEvents,
  fxCurrencyOptions,
  ledgerEventCurrencies,
  ledgerEventSearchHaystack,
  ledgerEventSymbol,
  ledgerFiltersActive,
} from "./ledgerEventFilter";

const accountId = "anonymous";

const events: LedgerEvent[] = [
  { id: "deposit", occurredAt: "2026-01-01", accountId, type: "CNY_DEPOSIT", amountCny: 1000, note: "payroll" },
  { id: "usd-in", occurredAt: "2026-01-01", accountId, type: "USD_DEPOSIT", amountUsd: 200 },
  { id: "fx", occurredAt: "2026-01-02", accountId, type: "FX_TO_USD", amountCny: 700, amountUsd: 100 },
  { id: "fx-cny", occurredAt: "2026-01-02", accountId, type: "FX_TO_CNY", amountUsd: 50, amountCny: 350 },
  { id: "buy-voo", occurredAt: "2026-01-03", accountId, type: "BUY", symbol: "VOO", quantity: 1, priceUsd: 500, feeUsd: 0, note: "core holding" },
  { id: "div-voo", occurredAt: "2026-02-01", accountId, type: "DIVIDEND", symbol: "VOO", grossAmountUsd: 2, withholdingTaxUsd: 0 },
  { id: "interest-hkd", occurredAt: "2026-02-02", accountId, type: "INTEREST", currency: "HKD", amount: 12.5 },
  { id: "interest-legacy", occurredAt: "2026-02-03", accountId, type: "INTEREST", amountUsd: 1.2 },
  { id: "fee", occurredAt: "2026-02-04", accountId, type: "FEE", amountUsd: 0.5, category: "ADR_FEE" },
  { id: "split", occurredAt: "2026-02-10", accountId, type: "STOCK_SPLIT", symbol: "YUM", newShares: 2, oldShares: 1 },
  { id: "cashback", occurredAt: "2026-02-11", accountId, type: "IN_KIND_CONTRIBUTION", source: "CASHBACK_REWARD", symbol: "VOO", quantity: 0.1, priceUsd: 500, currency: "USD" },
  { id: "sell", occurredAt: "2026-03-01", accountId, type: "SELL", symbol: "YUM", quantity: 1, priceUsd: 140, feeUsd: 0 },
  { id: "cny-out", occurredAt: "2026-03-02", accountId, type: "CNY_WITHDRAWAL", amountCny: 100 },
  { id: "usd-out", occurredAt: "2026-03-03", accountId, type: "USD_WITHDRAWAL", amountUsd: 20 },
  {
    id: "option",
    occurredAt: "2026-12-18",
    accountId,
    type: "OPTION_TRADE",
    underlying: "YUM",
    expiry: "2027-01-15",
    strike: 140,
    right: "PUT",
    multiplier: 100,
    action: "SELL_TO_OPEN",
    contracts: 1,
    premiumUsd: 2.5,
    feeUsd: 0,
    note: "cash secured",
  },
  {
    id: "expire",
    occurredAt: "2027-01-15",
    accountId,
    type: "OPTION_EXPIRATION",
    underlying: "YUM",
    expiry: "2027-01-15",
    strike: 140,
    right: "PUT",
    multiplier: 100,
    contracts: 1,
  },
];

const fields = (event: LedgerEvent) => ({
  typeLabel: event.type === "BUY" ? "Buy" : event.type === "OPTION_TRADE" ? "Option trade" : event.type,
  description: event.id === "buy-voo" ? "Buy 1 VOO @ $500.00" : event.note ?? event.id,
});

describe("ledger category filter", () => {
  it("puts cash, FX, dividends, interest and fees under FX, and stocks under Stocks", () => {
    expect(eventMatchesCategory(events[0], "ALL")).toBe(true);
    expect(eventMatchesCategory(events[0], "STOCKS")).toBe(false);
    expect(eventMatchesCategory(events[0], "FX")).toBe(true);
    expect(eventMatchesCategory(events[5], "STOCKS")).toBe(false);
    expect(eventMatchesCategory(events[5], "FX")).toBe(true);
  });

  it("maps stock, FX and option types onto the three category pills", () => {
    expect(events.filter((event) => eventMatchesCategory(event, "STOCKS")).map((event) => event.id)).toEqual([
      "buy-voo",
      "split",
      "cashback",
      "sell",
    ]);
    expect(events.filter((event) => eventMatchesCategory(event, "FX")).map((event) => event.id)).toEqual([
      "deposit",
      "usd-in",
      "fx",
      "fx-cny",
      "div-voo",
      "interest-hkd",
      "interest-legacy",
      "fee",
      "cny-out",
      "usd-out",
    ]);
    expect(events.filter((event) => eventMatchesCategory(event, "OPTIONS")).map((event) => event.id)).toEqual([
      "option",
      "expire",
    ]);
  });
});

describe("FX currency sub-filter", () => {
  it("reads currencies from the actual ledger fields", () => {
    expect(ledgerEventCurrencies(events[0])).toEqual(["CNY"]);
    expect(ledgerEventCurrencies(events[1])).toEqual(["USD"]);
    expect(ledgerEventCurrencies(events[2])).toEqual(["CNY", "USD"]);
    expect(ledgerEventCurrencies(events[3])).toEqual(["CNY", "USD"]);
    expect(ledgerEventCurrencies(events[5])).toEqual(["USD"]);
    expect(ledgerEventCurrencies(events[6])).toEqual(["HKD"]);
    expect(ledgerEventCurrencies(events[7])).toEqual(["USD"]);
    expect(ledgerEventCurrencies(events[8])).toEqual(["USD"]);
    expect(fxCurrencyOptions(events)).toEqual(["CNY", "USD", "HKD"]);
    expect(fxCurrencyOptions(events.filter((event) => event.type === "BUY"))).toEqual([]);
  });

  it("keeps FX conversions under All currencies, USD and CNY", () => {
    const conversion = events[2];
    expect(eventMatchesCurrency(conversion, "ALL")).toBe(true);
    expect(eventMatchesCurrency(conversion, "USD")).toBe(true);
    expect(eventMatchesCurrency(conversion, "CNY")).toBe(true);
    expect(eventMatchesCurrency(conversion, "HKD")).toBe(false);
    expect(eventMatchesCurrency(events[0], "CNY")).toBe(true);
    expect(eventMatchesCurrency(events[0], "USD")).toBe(false);
    expect(eventMatchesCurrency(events[6], "HKD")).toBe(true);
    expect(eventMatchesCurrency(events[5], "USD")).toBe(true);
  });

  it("applies the currency pill only while FX is selected", () => {
    expect(
      filterLedgerEvents(events, {
        category: "FX",
        currency: "HKD",
        query: "",
        month: "",
        searchFields: fields,
      }).map((event) => event.id),
    ).toEqual(["interest-hkd"]);
    expect(
      filterLedgerEvents(events, {
        category: "FX",
        currency: "CNY",
        query: "",
        month: "",
        searchFields: fields,
      }).map((event) => event.id),
    ).toEqual(["deposit", "fx", "fx-cny", "cny-out"]);
    expect(
      filterLedgerEvents(events, {
        category: "STOCKS",
        currency: "HKD",
        query: "",
        month: "",
        searchFields: fields,
      }).map((event) => event.id),
    ).toEqual(["buy-voo", "split", "cashback", "sell"]);
  });
});

describe("ledger keyword search", () => {
  it("reads symbol or underlying and matches case-insensitive trimmed substrings", () => {
    expect(ledgerEventSymbol(events[4])).toBe("VOO");
    expect(ledgerEventSymbol(events[14])).toBe("YUM");
    expect(ledgerEventSymbol(events[0])).toBe("");
    const haystack = ledgerEventSearchHaystack(events[4], fields(events[4]));
    expect(eventMatchesKeyword(haystack, "  voo ")).toBe(true);
    expect(eventMatchesKeyword(haystack, "CORE")).toBe(true);
    expect(eventMatchesKeyword(haystack, "2026-01")).toBe(true);
    expect(eventMatchesKeyword(haystack, "Buy")).toBe(true);
    expect(eventMatchesKeyword(haystack, "missing")).toBe(false);
    expect(eventMatchesKeyword(haystack, "   ")).toBe(true);
  });

  it("composes category, month and keyword without mutating the source", () => {
    const source = [...events];
    const matched = filterLedgerEvents(source, {
      category: "STOCKS",
      query: "yum",
      month: "2026-03",
      searchFields: fields,
    });
    expect(matched.map((event) => event.id)).toEqual(["sell"]);
    expect(source).toEqual(events);
  });

  it("finds option underlyings and notes, and reports whether filters are active", () => {
    expect(
      filterLedgerEvents(events, {
        category: "OPTIONS",
        query: "cash secured",
        month: "",
        searchFields: fields,
      }).map((event) => event.id),
    ).toEqual(["option"]);
    expect(ledgerFiltersActive("ALL", "", "")).toBe(false);
    expect(ledgerFiltersActive("ALL", "  ", "")).toBe(false);
    expect(ledgerFiltersActive("FX", "", "")).toBe(true);
    expect(ledgerFiltersActive("ALL", "voo", "")).toBe(true);
    expect(ledgerFiltersActive("ALL", "", "2026-01")).toBe(true);
  });
});
