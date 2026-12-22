export interface EtfHoldingRow {
  rank: number;
  ticker: string | null;
  name: string;
  weightPercent: number;
  sharesHeld: number | null;
  marketValueUsd: number | null;
  isin: string | null;
  cusip: string | null;
  country: string | null;
}

export interface EtfWeightSlice {
  name: string;
  weightPercent: number;
}

export interface EtfHoldingsPage {
  symbol: string;
  fundName: string | null;
  expenseRatioPercent: number | null;
  totalHoldings: number;
  asOfDate: string | null;
  source: string;
  start: number;
  count: number;
  query: string | null;
  matchedHoldings: number;
  holdings: EtfHoldingRow[];
  sectors: EtfWeightSlice[];
  countries: EtfWeightSlice[];
}

export class EtfHoldingsClientError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "EtfHoldingsClientError";
    this.status = status;
  }
}

/** Same Worker origin as the Yahoo chart bridge, on the holdings path. */
export function etfHoldingsEndpointFromBridge(bridgeUrl: string, isDev = false): string {
  const trimmed = bridgeUrl.trim();
  if (!trimmed) return isDev ? "/api/etf-holdings" : "";
  if (trimmed.startsWith("/")) return "/api/etf-holdings";
  try {
    const url = new URL(trimmed);
    url.pathname = url.pathname.replace(/\/api\/yahoo-chart\/?$/, "/api/etf-holdings");
    if (!url.pathname.endsWith("/api/etf-holdings")) {
      url.pathname = "/api/etf-holdings";
    }
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return "";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readPage(payload: unknown): EtfHoldingsPage {
  if (!isRecord(payload) || !Array.isArray(payload.holdings) || typeof payload.symbol !== "string") {
    throw new EtfHoldingsClientError(502, "ETF holdings response was invalid.");
  }
  return payload as unknown as EtfHoldingsPage;
}

export async function fetchEtfHoldingsPage(
  endpoint: string,
  options: { symbol: string; start?: number; count?: number; query?: string },
  fetcher: typeof fetch = fetch,
): Promise<EtfHoldingsPage> {
  if (!endpoint) throw new EtfHoldingsClientError(503, "ETF holdings bridge is not configured.");
  const url = new URL(endpoint, "http://localhost");
  url.searchParams.set("symbol", options.symbol);
  url.searchParams.set("start", String(options.start ?? 1));
  url.searchParams.set("count", String(options.count ?? 20));
  if (options.query) url.searchParams.set("q", options.query);
  const href = endpoint.startsWith("/") ? `${url.pathname}${url.search}` : url.toString();
  const response = await fetcher(href, { headers: { Accept: "application/json" } });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.error === "string"
      ? payload.error
      : "Unable to fetch ETF holdings.";
    throw new EtfHoldingsClientError(response.status, message);
  }
  return readPage(payload);
}
