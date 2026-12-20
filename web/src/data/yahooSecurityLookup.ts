import type { MarketDataAssetType, SecurityIdentifier } from "../domain/marketData";

export type YahooLookupExchange = "NASDAQ" | "NYSE" | "NYSE ARCA" | "NYSE AMERICAN";

export interface MappedYahooSecurity {
  security: SecurityIdentifier;
  name?: string;
}

export type YahooSecurityLookupResult =
  | { status: "mapped"; mapping: MappedYahooSecurity }
  | { status: "unsupported" }
  | { status: "unavailable"; reason: "NO_BRIDGE" | "NETWORK" | "RATE_LIMITED" | "INVALID" };

const YAHOO_EXCHANGES: Record<string, YahooLookupExchange> = {
  NMS: "NASDAQ",
  NGM: "NASDAQ",
  NCM: "NASDAQ",
  NASDAQ: "NASDAQ",
  NYQ: "NYSE",
  NYSE: "NYSE",
  PCX: "NYSE ARCA",
  NYSEARCA: "NYSE ARCA",
  ASE: "NYSE AMERICAN",
  AMEX: "NYSE AMERICAN",
};

type FetchFunction = typeof globalThis.fetch;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Ledger symbols keep dots (`BRK.B`); Yahoo chart requests use hyphens (`BRK-B`). */
export function yahooLookupSymbol(symbol: string): string {
  return symbol.trim().toUpperCase().replaceAll(".", "-");
}

export function isYahooLookupSymbol(symbol: string): boolean {
  return /^[A-Z][A-Z0-9-]{0,19}$/.test(symbol);
}

function mappedAssetType(instrumentType: unknown): MarketDataAssetType | undefined {
  if (instrumentType === "EQUITY") return "STOCK";
  if (instrumentType === "ETF") return "ETF";
  return undefined;
}

function mappedName(meta: Record<string, unknown>): string | undefined {
  for (const key of ["longName", "shortName"] as const) {
    const value = meta[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

/**
 * Maps Yahoo chart `meta` onto Atlas security-profile fields.
 * Unsupported listings stay unmapped so the user can still enter them manually.
 */
export function mapYahooChartMeta(
  meta: unknown,
  positionSymbol: string,
): YahooSecurityLookupResult {
  const storedSymbol = positionSymbol.trim().toUpperCase();
  if (!storedSymbol || !record(meta)) return { status: "unsupported" };

  const yahooSymbol = yahooLookupSymbol(storedSymbol);
  if (typeof meta.symbol === "string" && meta.symbol.trim().toUpperCase() !== yahooSymbol) {
    return { status: "unsupported" };
  }

  const assetType = mappedAssetType(meta.instrumentType);
  const exchangeName = typeof meta.exchangeName === "string"
    ? meta.exchangeName.trim().toUpperCase()
    : "";
  const exchange = YAHOO_EXCHANGES[exchangeName];
  if (meta.currency !== "USD" || !assetType || !exchange) {
    return { status: "unsupported" };
  }

  return {
    status: "mapped",
    mapping: {
      security: {
        symbol: storedSymbol,
        exchange,
        currency: "USD",
        assetType,
      },
      name: mappedName(meta),
    },
  };
}

function chartMeta(body: unknown): unknown {
  if (!record(body) || !record(body.chart) || body.chart.error) return undefined;
  if (!Array.isArray(body.chart.result) || body.chart.result.length !== 1) return undefined;
  const result = body.chart.result[0];
  return record(result) ? result.meta : undefined;
}

export async function lookupYahooSecurity(
  positionSymbol: string,
  endpoint: string,
  fetchFunction: FetchFunction = globalThis.fetch.bind(globalThis),
): Promise<YahooSecurityLookupResult> {
  const storedSymbol = positionSymbol.trim().toUpperCase();
  const yahooSymbol = yahooLookupSymbol(storedSymbol);
  if (!endpoint.trim()) return { status: "unavailable", reason: "NO_BRIDGE" };
  if (!storedSymbol || !isYahooLookupSymbol(yahooSymbol)) return { status: "unsupported" };

  let response: Response;
  try {
    const separator = endpoint.includes("?") ? "&" : "?";
    response = await fetchFunction(
      `${endpoint}${separator}symbol=${encodeURIComponent(yahooSymbol)}`,
      { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15000) },
    );
  } catch {
    return { status: "unavailable", reason: "NETWORK" };
  }

  if (response.status === 429) return { status: "unavailable", reason: "RATE_LIMITED" };
  if (response.status === 404) return { status: "unsupported" };
  if (!response.ok) return { status: "unavailable", reason: "NETWORK" };

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { status: "unavailable", reason: "INVALID" };
  }

  const meta = chartMeta(body);
  if (meta === undefined) return { status: "unavailable", reason: "INVALID" };
  return mapYahooChartMeta(meta, storedSymbol);
}
