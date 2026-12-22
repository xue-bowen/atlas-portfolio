export const ETF_HOLDINGS_USER_AGENT =
  "AtlasPortfolio/1.0 (atlas-portfolio@users.noreply.github.com)";
export const ETF_HOLDINGS_DEFAULT_COUNT = 20;
export const ETF_HOLDINGS_MAX_COUNT = 100;
export const ETF_HOLDINGS_CACHE_SECONDS = 86_400;
export const REQUEST_TIMEOUT_MS = 25_000;
export const MAX_HOLDINGS = 20_000;
export const MAX_ISSUER_BYTES = 8_000_000;

export type EtfHoldingsSource =
  | "Vanguard"
  | "Invesco"
  | "iShares"
  | "SPDR"
  | "Schwab"
  | "StockAnalysis"
  | "SEC N-PORT";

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

export interface EtfHoldingsSnapshot {
  symbol: string;
  fundName: string | null;
  expenseRatioPercent: number | null;
  totalHoldings: number;
  asOfDate: string | null;
  source: EtfHoldingsSource;
  holdings: EtfHoldingRow[];
  sectors: EtfWeightSlice[];
  countries: EtfWeightSlice[];
}

export interface IssuerHoldingsSnapshot {
  fundName: string | null;
  expenseRatioPercent: number | null;
  asOfDate: string | null;
  source: EtfHoldingsSource;
  holdings: Omit<EtfHoldingRow, "rank">[];
  sectors: EtfWeightSlice[];
  countries: EtfWeightSlice[];
}

export class EtfHoldingsRequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "EtfHoldingsRequestError";
    this.status = status;
  }
}

const ISO_COUNTRY_NAMES: Record<string, string> = {
  AR: "Argentina", AU: "Australia", AT: "Austria", BE: "Belgium", BR: "Brazil",
  CA: "Canada", CL: "Chile", CN: "China", CO: "Colombia", CZ: "Czech Republic",
  DK: "Denmark", EG: "Egypt", FI: "Finland", FR: "France", DE: "Germany",
  GR: "Greece", HK: "Hong Kong", HU: "Hungary", IN: "India", ID: "Indonesia",
  IE: "Ireland", IL: "Israel", IT: "Italy", JP: "Japan", KR: "Korea",
  KW: "Kuwait", LU: "Luxembourg", MY: "Malaysia", MX: "Mexico", NL: "Netherlands",
  NZ: "New Zealand", NO: "Norway", PE: "Peru", PH: "Philippines", PL: "Poland",
  PT: "Portugal", QA: "Qatar", SA: "Saudi Arabia", SG: "Singapore", ZA: "South Africa",
  ES: "Spain", SE: "Sweden", CH: "Switzerland", TW: "Taiwan", TH: "Thailand",
  TR: "Turkey", AE: "United Arab Emirates", GB: "United Kingdom", US: "United States",
};

const MONTHS: Record<string, string> = {
  jan: "01", january: "01", feb: "02", february: "02", mar: "03", march: "03",
  apr: "04", april: "04", may: "05", jun: "06", june: "06", jul: "07", july: "07",
  aug: "08", august: "08", sep: "09", sept: "09", september: "09", oct: "10",
  october: "10", nov: "11", november: "11", dec: "12", december: "12",
};

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function asFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(/,/g, "").replace(/%/g, "").trim());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function asTrimmed(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed ? trimmed : null;
}

export function calendarDate(value: unknown): string | null {
  const text = asTrimmed(value);
  if (!text) return null;
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  if (iso) return iso[1];
  const us = /^([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})$/.exec(text);
  if (us) {
    const month = MONTHS[us[1].toLowerCase()];
    if (month) return `${us[3]}-${month}-${us[2].padStart(2, "0")}`;
  }
  const dmy = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(text);
  if (dmy) {
    const month = MONTHS[dmy[2].toLowerCase()];
    if (month) return `${dmy[3]}-${month}-${dmy[1].padStart(2, "0")}`;
  }
  const asOf = /as of\s+(\d{1,2}-[A-Za-z]{3}-\d{4}|[A-Za-z]+\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2})/i.exec(text);
  return asOf ? calendarDate(asOf[1].replace(",", "")) ?? calendarDate(asOf[1]) : null;
}

export function countryName(codeOrName: string): string {
  const upper = codeOrName.trim().toUpperCase();
  return ISO_COUNTRY_NAMES[upper] ?? codeOrName.trim();
}

export function cleanTicker(value: unknown): string | null {
  const ticker = asTrimmed(value);
  if (!ticker || ticker === "-" || ticker === "--" || ticker.toUpperCase() === "N/A") return null;
  return ticker;
}

export function rankHoldings(rows: Omit<EtfHoldingRow, "rank">[]): EtfHoldingRow[] {
  return rows
    .slice()
    .sort((left, right) => right.weightPercent - left.weightPercent || left.name.localeCompare(right.name))
    .map((row, index) => ({ ...row, rank: index + 1 }));
}

export function aggregateNamedWeights(
  holdings: readonly Pick<EtfHoldingRow, "weightPercent">[],
  key: (holding: Pick<EtfHoldingRow, "weightPercent"> & { country?: string | null; sector?: string | null }) => string | null,
): EtfWeightSlice[] {
  const totals = new Map<string, number>();
  for (const holding of holdings) {
    const name = key(holding);
    if (!name) continue;
    totals.set(name, (totals.get(name) ?? 0) + holding.weightPercent);
  }
  return [...totals.entries()]
    .map(([name, weightPercent]) => ({ name, weightPercent }))
    .sort((left, right) => right.weightPercent - left.weightPercent);
}

export function aggregateCountryWeights(
  holdings: readonly Pick<EtfHoldingRow, "country" | "weightPercent">[],
): EtfWeightSlice[] {
  return aggregateNamedWeights(holdings, (holding) => holding.country ?? null);
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    if (char !== "\r") cell += char;
  }
  if (cell || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function headerIndex(headers: readonly string[], names: readonly string[]): number {
  const normalized = headers.map((header) => header.replace(/\s+/g, " ").trim().toLowerCase());
  for (const name of names) {
    const index = normalized.indexOf(name.toLowerCase());
    if (index >= 0) return index;
  }
  return -1;
}

export async function readLimitedBytes(response: Response, limit: number, label: string): Promise<Uint8Array> {
  if (Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw new EtfHoldingsRequestError(502, `${label} exceeds the size limit.`);
  }
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        throw new EtfHoldingsRequestError(502, `${label} exceeds the size limit.`);
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function readLimitedText(response: Response, limit: number, label: string): Promise<string> {
  return new TextDecoder().decode(await readLimitedBytes(response, limit, label));
}

export async function fetchBytes(
  url: string,
  fetcher: typeof fetch,
  options: {
    accept: string;
    limit: number;
    label: string;
    userAgent?: string;
    headers?: Record<string, string>;
  },
): Promise<{ status: number; body: Uint8Array; contentType: string | null }> {
  const response = await fetcher(url, {
    headers: {
      Accept: options.accept,
      "User-Agent": options.userAgent ?? ETF_HOLDINGS_USER_AGENT,
      ...options.headers,
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    redirect: "manual",
  });
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel();
    throw new EtfHoldingsRequestError(502, `${options.label} redirected unexpectedly.`);
  }
  const body = await readLimitedBytes(response, options.limit, options.label);
  return { status: response.status, body, contentType: response.headers.get("content-type") };
}

export async function fetchText(
  url: string,
  fetcher: typeof fetch,
  options: {
    accept: string;
    limit: number;
    label: string;
    userAgent?: string;
    headers?: Record<string, string>;
  },
): Promise<{ status: number; body: string }> {
  const response = await fetchBytes(url, fetcher, options);
  return { status: response.status, body: new TextDecoder().decode(response.body) };
}

export function parseJson(body: string, label: string): unknown {
  try {
    return JSON.parse(body) as unknown;
  } catch {
    throw new EtfHoldingsRequestError(502, `${label} did not return JSON.`);
  }
}

export function snapshotFromIssuer(symbol: string, issuer: IssuerHoldingsSnapshot): EtfHoldingsSnapshot | null {
  const ranked = rankHoldings(issuer.holdings.filter((row) => row.name && Number.isFinite(row.weightPercent)));
  if (ranked.length === 0) return null;
  return {
    symbol,
    fundName: issuer.fundName,
    expenseRatioPercent: issuer.expenseRatioPercent,
    totalHoldings: ranked.length,
    asOfDate: issuer.asOfDate,
    source: issuer.source,
    holdings: ranked.slice(0, MAX_HOLDINGS),
    sectors: issuer.sectors,
    countries: issuer.countries.length > 0 ? issuer.countries : aggregateCountryWeights(ranked),
  };
}
