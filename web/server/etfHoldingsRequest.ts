import { isYahooChartSymbol } from "./yahooChartRequest.ts";

export const ETF_HOLDINGS_USER_AGENT =
  "AtlasPortfolio/1.0 (atlas-portfolio@users.noreply.github.com)";
export const ETF_HOLDINGS_DEFAULT_COUNT = 20;
export const ETF_HOLDINGS_MAX_COUNT = 100;
export const ETF_HOLDINGS_CACHE_SECONDS = 86_400;

const VANGUARD_PAGE_SIZE = 2_000;
const MAX_VANGUARD_JSON_BYTES = 8_000_000;
const MAX_SEC_JSON_BYTES = 4_000_000;
const MAX_SEC_XML_BYTES = 10_000_000;
const REQUEST_TIMEOUT_MS = 12_000;
const MAX_HOLDINGS = 20_000;

export type EtfHoldingsSource = "Vanguard" | "SEC N-PORT";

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

export interface EtfHoldingsPage extends Omit<EtfHoldingsSnapshot, "holdings"> {
  start: number;
  count: number;
  query: string | null;
  matchedHoldings: number;
  holdings: EtfHoldingRow[];
}

export interface EtfHoldingsQuery {
  symbol: string;
  start: number;
  count: number;
  query: string | null;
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

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(/,/g, ""));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function asTrimmed(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed ? trimmed : null;
}

function calendarDate(value: unknown): string | null {
  const text = asTrimmed(value);
  if (!text) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  return match ? match[1] : null;
}

function countryName(codeOrName: string): string {
  const upper = codeOrName.trim().toUpperCase();
  return ISO_COUNTRY_NAMES[upper] ?? codeOrName.trim();
}

export function isEtfHoldingsSymbol(symbol: string): boolean {
  return isYahooChartSymbol(symbol);
}

export function parseEtfHoldingsQuery(params: URLSearchParams): EtfHoldingsQuery {
  const allowed = new Set(["symbol", "start", "count", "q"]);
  if ([...params.keys()].some((key) => !allowed.has(key))) {
    throw new EtfHoldingsRequestError(400, "Only symbol, start, count, and q are supported.");
  }
  if (params.getAll("symbol").length !== 1) {
    throw new EtfHoldingsRequestError(400, "A single US ETF symbol is required.");
  }
  const symbol = (params.get("symbol") ?? "").trim().toUpperCase();
  if (!isEtfHoldingsSymbol(symbol)) {
    throw new EtfHoldingsRequestError(400, "A single US ETF symbol is required.");
  }
  const startRaw = params.get("start");
  const countRaw = params.get("count");
  if (params.getAll("start").length > 1 || params.getAll("count").length > 1 || params.getAll("q").length > 1) {
    throw new EtfHoldingsRequestError(400, "Duplicate query parameters are not supported.");
  }
  const start = startRaw === null || startRaw === "" ? 1 : Number(startRaw);
  const count = countRaw === null || countRaw === "" ? ETF_HOLDINGS_DEFAULT_COUNT : Number(countRaw);
  if (!Number.isInteger(start) || start < 1) {
    throw new EtfHoldingsRequestError(400, "start must be a 1-indexed integer.");
  }
  if (!Number.isInteger(count) || count < 1 || count > ETF_HOLDINGS_MAX_COUNT) {
    throw new EtfHoldingsRequestError(400, `count must be an integer from 1 to ${ETF_HOLDINGS_MAX_COUNT}.`);
  }
  const queryRaw = params.get("q");
  const query = queryRaw === null ? null : queryRaw.trim();
  if (query !== null && (query.length === 0 || query.length > 40 || /[<>]/.test(query))) {
    throw new EtfHoldingsRequestError(400, "q must be a short ticker or name search.");
  }
  return { symbol, start, count, query };
}

async function readLimitedText(response: Response, limit: number, label: string): Promise<string> {
  if (Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw new EtfHoldingsRequestError(502, `${label} exceeds the size limit.`);
  }
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        throw new EtfHoldingsRequestError(502, `${label} exceeds the size limit.`);
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

async function fetchText(
  url: string,
  fetcher: typeof fetch,
  options: { accept: string; limit: number; label: string; userAgent?: string },
): Promise<{ status: number; body: string }> {
  const response = await fetcher(url, {
    headers: {
      Accept: options.accept,
      "User-Agent": options.userAgent ?? ETF_HOLDINGS_USER_AGENT,
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    redirect: "manual",
  });
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel();
    throw new EtfHoldingsRequestError(502, `${options.label} redirected unexpectedly.`);
  }
  const body = await readLimitedText(response, options.limit, options.label);
  return { status: response.status, body };
}

function parseJson(body: string, label: string): unknown {
  try {
    return JSON.parse(body) as unknown;
  } catch {
    throw new EtfHoldingsRequestError(502, `${label} did not return JSON.`);
  }
}

export function parseVanguardProfile(payload: unknown, symbol: string): {
  fundName: string | null;
  expenseRatioPercent: number | null;
} | null {
  if (!record(payload) || !record(payload.fundProfile)) return null;
  const profile = payload.fundProfile;
  const ticker = asTrimmed(profile.ticker)?.toUpperCase();
  if (ticker && ticker !== symbol) return null;
  const fundName = asTrimmed(profile.longName) ?? asTrimmed(profile.shortName);
  if (!fundName) return null;
  return {
    fundName,
    expenseRatioPercent: asFiniteNumber(profile.expenseRatio),
  };
}

function parseWeightItems(items: unknown, nameKey: string, weightKey: string): EtfWeightSlice[] {
  if (!Array.isArray(items)) return [];
  const slices: EtfWeightSlice[] = [];
  for (const item of items) {
    if (!record(item)) continue;
    const name = asTrimmed(item[nameKey]);
    const weight = asFiniteNumber(item[weightKey]);
    if (!name || weight === null || weight <= 0) continue;
    slices.push({ name, weightPercent: weight });
  }
  return slices.sort((left, right) => right.weightPercent - left.weightPercent);
}

export function parseVanguardDiversification(payload: unknown): {
  sectors: EtfWeightSlice[];
  countries: EtfWeightSlice[];
  asOfDate: string | null;
} {
  if (!record(payload)) return { sectors: [], countries: [], asOfDate: null };
  let sectors: EtfWeightSlice[] = [];
  let sectorDate: string | null = null;
  if (record(payload.sector)) {
    sectorDate = calendarDate(payload.sector.currentAsOfDate);
    const groups = Array.isArray(payload.sector.long) ? payload.sector.long : [];
    const items = groups.flatMap((group) => (record(group) && Array.isArray(group.item) ? group.item : []));
    sectors = parseWeightItems(items, "name", "currYrPct");
  }
  let countries: EtfWeightSlice[] = [];
  let countryDate: string | null = null;
  if (record(payload.country)) {
    countryDate = calendarDate(payload.country.currentAsOfDate);
    countries = parseWeightItems(payload.country.item, "name", "currYrPct");
  }
  return { sectors, countries, asOfDate: sectorDate ?? countryDate };
}

export function parseVanguardHoldingsPage(payload: unknown): {
  size: number;
  asOfDate: string | null;
  holdings: Omit<EtfHoldingRow, "rank">[];
} | null {
  if (!record(payload) || !record(payload.fund) || !Array.isArray(payload.fund.entity)) return null;
  const size = asFiniteNumber(payload.size);
  if (size === null || size < 0) return null;
  const holdings: Omit<EtfHoldingRow, "rank">[] = [];
  for (const entity of payload.fund.entity) {
    if (!record(entity)) continue;
    const name = asTrimmed(entity.longName) ?? asTrimmed(entity.shortName);
    const weight = asFiniteNumber(entity.percentWeight);
    if (!name || weight === null) continue;
    holdings.push({
      ticker: asTrimmed(entity.ticker),
      name,
      weightPercent: weight,
      sharesHeld: asFiniteNumber(entity.sharesHeld),
      marketValueUsd: asFiniteNumber(entity.marketValue),
      isin: asTrimmed(entity.isin),
      cusip: asTrimmed(entity.cusip),
      country: null,
    });
  }
  return {
    size,
    asOfDate: calendarDate(payload.asOfDate) ?? calendarDate(
      record(payload.fund.entity[0]) ? payload.fund.entity[0].asOfDate : null,
    ),
    holdings,
  };
}

function xmlBlocks(xml: string, tag: string): string[] {
  const pattern = new RegExp(
    `<(?:[\\w.-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[\\w.-]+:)?${tag}>`,
    "gi",
  );
  return [...xml.matchAll(pattern)].map((match) => match[1] ?? "");
}

function xmlText(block: string, tag: string): string | null {
  const pattern = new RegExp(
    `<(?:[\\w.-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[\\w.-]+:)?${tag}>`,
    "i",
  );
  const match = pattern.exec(block);
  if (!match) return null;
  return asTrimmed(match[1]?.replace(/<[^>]+>/g, " ") ?? "");
}

function xmlAttr(block: string, tag: string, attr: string): string | null {
  const pattern = new RegExp(
    `<(?:[\\w.-]+:)?${tag}\\b([^>]*)/?>`,
    "i",
  );
  const match = pattern.exec(block);
  if (!match) return null;
  const attrs = match[1] ?? "";
  const attrMatch = new RegExp(`\\b${attr}\\s*=\\s*["']([^"']+)["']`, "i").exec(attrs);
  return asTrimmed(attrMatch?.[1] ?? null);
}

export function parseNportXml(xml: string): {
  seriesId: string | null;
  fundName: string | null;
  asOfDate: string | null;
  holdings: Omit<EtfHoldingRow, "rank">[];
} {
  const seriesId = xmlText(xml, "seriesId");
  const fundName = xmlText(xml, "seriesName") ?? xmlText(xml, "regName");
  const asOfDate = calendarDate(xmlText(xml, "repPdDate") ?? xmlText(xml, "repPdEnd"));
  const holdings: Omit<EtfHoldingRow, "rank">[] = [];
  for (const block of xmlBlocks(xml, "invstOrSec")) {
    const name = xmlText(block, "name") ?? xmlText(block, "title");
    const weight = asFiniteNumber(xmlText(block, "pctVal"));
    if (!name || weight === null) continue;
    const countryCode = xmlText(block, "invCountry");
    holdings.push({
      ticker: xmlAttr(block, "ticker", "value") ?? xmlText(block, "ticker"),
      name,
      weightPercent: weight,
      sharesHeld: asFiniteNumber(xmlText(block, "balance")),
      marketValueUsd: asFiniteNumber(xmlText(block, "valUSD")),
      isin: xmlAttr(block, "isin", "value") ?? xmlText(block, "isin"),
      cusip: xmlText(block, "cusip"),
      country: countryCode ? countryName(countryCode) : null,
    });
  }
  holdings.sort((left, right) => right.weightPercent - left.weightPercent);
  return { seriesId, fundName, asOfDate, holdings };
}

export function aggregateCountryWeights(
  holdings: readonly Pick<EtfHoldingRow, "country" | "weightPercent">[],
): EtfWeightSlice[] {
  const totals = new Map<string, number>();
  for (const holding of holdings) {
    if (!holding.country) continue;
    totals.set(holding.country, (totals.get(holding.country) ?? 0) + holding.weightPercent);
  }
  return [...totals.entries()]
    .map(([name, weightPercent]) => ({ name, weightPercent }))
    .sort((left, right) => right.weightPercent - left.weightPercent);
}

export function parseMutualFundTickerMap(payload: unknown): Map<string, { cik: string; seriesId: string | null }> {
  const map = new Map<string, { cik: string; seriesId: string | null }>();
  if (!record(payload) || !Array.isArray(payload.fields) || !Array.isArray(payload.data)) return map;
  const fields = payload.fields.map((field) => String(field));
  const cikIndex = fields.indexOf("cik");
  const seriesIndex = fields.indexOf("seriesId");
  const symbolIndex = fields.indexOf("symbol");
  if (cikIndex < 0 || symbolIndex < 0) return map;
  for (const row of payload.data) {
    if (!Array.isArray(row)) continue;
    const symbol = asTrimmed(String(row[symbolIndex] ?? ""))?.toUpperCase();
    const cikNumber = asFiniteNumber(row[cikIndex]);
    if (!symbol || cikNumber === null) continue;
    map.set(symbol, {
      cik: String(Math.trunc(cikNumber)).padStart(10, "0"),
      seriesId: seriesIndex >= 0 ? asTrimmed(String(row[seriesIndex] ?? "")) : null,
    });
  }
  return map;
}

export function parseSecSearchIndexCik(payload: unknown, symbol: string): string | null {
  if (!record(payload) || !record(payload.hits) || !Array.isArray(payload.hits.hits)) return null;
  const wanted = symbol.toUpperCase();
  for (const hit of payload.hits.hits) {
    if (!record(hit)) continue;
    const source = record(hit._source) ? hit._source : null;
    const tickers = asTrimmed(source?.tickers)?.toUpperCase() ?? "";
    const tickerList = tickers.split(/[,\s]+/).filter(Boolean);
    if (tickerList.includes(wanted) || asTrimmed(source?.entity)?.toUpperCase().includes(`(${wanted})`)) {
      const cik = asTrimmed(hit._id) ?? asTrimmed(source?.cik);
      if (cik && /^\d+$/.test(cik)) return cik.padStart(10, "0");
    }
  }
  return null;
}

export function nportFilingsNewestFirst(payload: unknown): { accession: string; form: string; date: string }[] {
  if (!record(payload) || !record(payload.filings) || !record(payload.filings.recent)) return [];
  const recent = payload.filings.recent;
  if (!Array.isArray(recent.form) || !Array.isArray(recent.accessionNumber)) return [];
  const rows: { accession: string; form: string; date: string }[] = [];
  for (let index = 0; index < recent.form.length; index += 1) {
    const form = String(recent.form[index] ?? "");
    if (form !== "NPORT-P" && form !== "NPORT-P/A") continue;
    const accession = asTrimmed(recent.accessionNumber[index]);
    if (!accession) continue;
    rows.push({
      accession,
      form,
      date: asTrimmed(Array.isArray(recent.filingDate) ? recent.filingDate[index] : null) ?? "",
    });
  }
  return rows.sort((left, right) => right.date.localeCompare(left.date) || left.form.localeCompare(right.form));
}

export function parseEftsNportHits(payload: unknown): { accession: string; cik: string; date: string; form: string }[] {
  if (!record(payload) || !record(payload.hits) || !Array.isArray(payload.hits.hits)) return [];
  const rows: { accession: string; cik: string; date: string; form: string }[] = [];
  for (const hit of payload.hits.hits) {
    if (!record(hit) || !record(hit._source)) continue;
    const form = asTrimmed(hit._source.form) ?? asTrimmed(hit._source.file_type) ?? "";
    if (form !== "NPORT-P" && form !== "NPORT-P/A") continue;
    const accession = asTrimmed(hit._source.adsh);
    const cikList = Array.isArray(hit._source.ciks) ? hit._source.ciks : [];
    const cik = asTrimmed(cikList[0] != null ? String(cikList[0]) : null)?.replace(/\D/g, "").padStart(10, "0");
    if (!accession || !cik) continue;
    rows.push({
      accession,
      cik,
      date: asTrimmed(hit._source.file_date) ?? "",
      form,
    });
  }
  return rows.sort((left, right) => right.date.localeCompare(left.date) || left.form.localeCompare(right.form));
}

function rankHoldings(rows: Omit<EtfHoldingRow, "rank">[]): EtfHoldingRow[] {
  return rows
    .slice()
    .sort((left, right) => right.weightPercent - left.weightPercent || left.name.localeCompare(right.name))
    .map((row, index) => ({ ...row, rank: index + 1 }));
}

function vanguardUrl(symbol: string, path: string): string {
  return `https://investor.vanguard.com/vmf/api/${symbol.toLowerCase()}/${path}`;
}

async function loadVanguardSnapshot(
  symbol: string,
  fetcher: typeof fetch,
): Promise<EtfHoldingsSnapshot | null> {
  const profileResponse = await fetchText(vanguardUrl(symbol, "profile"), fetcher, {
    accept: "application/json",
    limit: MAX_VANGUARD_JSON_BYTES,
    label: "Vanguard profile",
  });
  if (profileResponse.status !== 200) return null;
  const profile = parseVanguardProfile(parseJson(profileResponse.body, "Vanguard profile"), symbol);
  if (!profile) return null;

  const holdings: Omit<EtfHoldingRow, "rank">[] = [];
  let total = 0;
  let asOfDate: string | null = null;
  for (let start = 1; start <= MAX_HOLDINGS; start += VANGUARD_PAGE_SIZE) {
    const pageResponse = await fetchText(
      `${vanguardUrl(symbol, "portfolio-holding/stock")}?start=${start}&count=${VANGUARD_PAGE_SIZE}`,
      fetcher,
      { accept: "application/json", limit: MAX_VANGUARD_JSON_BYTES, label: "Vanguard holdings" },
    );
    if (pageResponse.status !== 200) return null;
    const page = parseVanguardHoldingsPage(parseJson(pageResponse.body, "Vanguard holdings"));
    if (!page) return null;
    total = page.size;
    asOfDate = page.asOfDate ?? asOfDate;
    holdings.push(...page.holdings);
    if (page.holdings.length === 0 || holdings.length >= page.size || page.holdings.length < VANGUARD_PAGE_SIZE) {
      break;
    }
  }
  if (total <= 0 || holdings.length === 0) return null;

  let sectors: EtfWeightSlice[] = [];
  let countries: EtfWeightSlice[] = [];
  try {
    const diversificationResponse = await fetchText(vanguardUrl(symbol, "diversification"), fetcher, {
      accept: "application/json",
      limit: MAX_VANGUARD_JSON_BYTES,
      label: "Vanguard diversification",
    });
    if (diversificationResponse.status === 200) {
      const parsed = parseVanguardDiversification(parseJson(diversificationResponse.body, "Vanguard diversification"));
      sectors = parsed.sectors;
      countries = parsed.countries;
      asOfDate = asOfDate ?? parsed.asOfDate;
    }
  } catch {
    // Diversification is optional metadata; holdings can still be shown.
  }

  return {
    symbol,
    fundName: profile.fundName,
    expenseRatioPercent: profile.expenseRatioPercent,
    totalHoldings: total,
    asOfDate,
    source: "Vanguard",
    holdings: rankHoldings(holdings),
    sectors,
    countries,
  };
}

function accessionPath(accession: string): string {
  return accession.replace(/-/g, "");
}

async function fetchNportXml(
  cik: string,
  accession: string,
  fetcher: typeof fetch,
): Promise<string> {
  const cikPath = String(Number(cik));
  const url = `https://www.sec.gov/Archives/edgar/data/${cikPath}/${accessionPath(accession)}/primary_doc.xml`;
  const response = await fetchText(url, fetcher, {
    accept: "application/xml, text/xml, */*",
    limit: MAX_SEC_XML_BYTES,
    label: "SEC N-PORT filing",
  });
  if (response.status !== 200) {
    throw new EtfHoldingsRequestError(502, `SEC N-PORT filing returned HTTP ${response.status}.`);
  }
  return response.body;
}

async function loadSecSnapshot(symbol: string, fetcher: typeof fetch): Promise<EtfHoldingsSnapshot> {
  const mapResponse = await fetchText("https://www.sec.gov/files/company_tickers_mf.json", fetcher, {
    accept: "application/json",
    limit: MAX_SEC_JSON_BYTES,
    label: "SEC fund ticker map",
  });
  if (mapResponse.status !== 200) {
    throw new EtfHoldingsRequestError(502, `SEC fund ticker map returned HTTP ${mapResponse.status}.`);
  }
  const tickerMap = parseMutualFundTickerMap(parseJson(mapResponse.body, "SEC fund ticker map"));
  let cik = tickerMap.get(symbol)?.cik ?? null;
  const seriesId = tickerMap.get(symbol)?.seriesId ?? null;

  if (!cik) {
    const searchResponse = await fetchText(
      `https://efts.sec.gov/LATEST/search-index?keysTyped=${encodeURIComponent(symbol)}`,
      fetcher,
      { accept: "application/json", limit: MAX_SEC_JSON_BYTES, label: "SEC ticker search" },
    );
    if (searchResponse.status !== 200) {
      throw new EtfHoldingsRequestError(502, `SEC ticker search returned HTTP ${searchResponse.status}.`);
    }
    cik = parseSecSearchIndexCik(parseJson(searchResponse.body, "SEC ticker search"), symbol);
  }
  if (!cik) {
    throw new EtfHoldingsRequestError(404, "No free holdings source covered this ETF.");
  }

  const candidates: { accession: string; cik: string }[] = [];
  if (seriesId) {
    try {
      const seriesSearch = await fetchText(
        `https://efts.sec.gov/LATEST/search-index?q=${encodeURIComponent(`"${seriesId}"`)}&forms=NPORT-P`,
        fetcher,
        { accept: "application/json", limit: MAX_SEC_JSON_BYTES, label: "SEC series search" },
      );
      if (seriesSearch.status === 200) {
        for (const hit of parseEftsNportHits(parseJson(seriesSearch.body, "SEC series search"))) {
          candidates.push({ accession: hit.accession, cik: hit.cik });
        }
      }
    } catch {
      // Fall through to the submissions list.
    }
  }

  const submissionsResponse = await fetchText(`https://data.sec.gov/submissions/CIK${cik}.json`, fetcher, {
    accept: "application/json",
    limit: MAX_SEC_JSON_BYTES,
    label: "SEC submissions",
  });
  if (submissionsResponse.status !== 200) {
    throw new EtfHoldingsRequestError(502, `SEC submissions returned HTTP ${submissionsResponse.status}.`);
  }
  const submissions = parseJson(submissionsResponse.body, "SEC submissions");
  for (const filing of nportFilingsNewestFirst(submissions)) {
    if (!candidates.some((item) => item.accession === filing.accession)) {
      candidates.push({ accession: filing.accession, cik });
    }
  }
  if (candidates.length === 0) {
    throw new EtfHoldingsRequestError(404, "No SEC N-PORT holdings filing was found for this ETF.");
  }

  const scanLimit = seriesId ? 12 : 4;
  let lastError: EtfHoldingsRequestError | null = null;
  for (const candidate of candidates.slice(0, scanLimit)) {
    try {
      const xml = await fetchNportXml(candidate.cik, candidate.accession, fetcher);
      const parsed = parseNportXml(xml);
      if (seriesId && parsed.seriesId && parsed.seriesId !== seriesId) continue;
      if (parsed.holdings.length === 0) continue;
      const ranked = rankHoldings(parsed.holdings);
      return {
        symbol,
        fundName: parsed.fundName,
        expenseRatioPercent: null,
        totalHoldings: ranked.length,
        asOfDate: parsed.asOfDate,
        source: "SEC N-PORT",
        holdings: ranked,
        sectors: [],
        countries: aggregateCountryWeights(ranked),
      };
    } catch (error) {
      lastError = error instanceof EtfHoldingsRequestError
        ? error
        : new EtfHoldingsRequestError(502, "Unable to read the SEC N-PORT filing.");
    }
  }
  throw lastError ?? new EtfHoldingsRequestError(404, "No SEC N-PORT holdings matched this ETF.");
}

export async function loadEtfHoldingsSnapshot(
  symbol: string,
  fetcher: typeof fetch = fetch,
): Promise<EtfHoldingsSnapshot> {
  if (!isEtfHoldingsSymbol(symbol)) {
    throw new EtfHoldingsRequestError(400, "A single US ETF symbol is required.");
  }
  try {
    const vanguard = await loadVanguardSnapshot(symbol, fetcher);
    if (vanguard) return vanguard;
  } catch (error) {
    if (error instanceof EtfHoldingsRequestError && error.status === 502 && /size limit/.test(error.message)) {
      throw error;
    }
    // Fall through to SEC when Vanguard is missing or incomplete.
  }
  try {
    return await loadSecSnapshot(symbol, fetcher);
  } catch (error) {
    if (error instanceof EtfHoldingsRequestError) throw error;
    throw new EtfHoldingsRequestError(502, "Unable to fetch ETF holdings.");
  }
}

export function pageEtfHoldings(snapshot: EtfHoldingsSnapshot, query: EtfHoldingsQuery): EtfHoldingsPage {
  const needle = query.query?.toLowerCase() ?? null;
  const filtered = needle
    ? snapshot.holdings.filter((row) =>
      (row.ticker ?? "").toLowerCase().includes(needle) || row.name.toLowerCase().includes(needle))
    : snapshot.holdings;
  const startIndex = query.start - 1;
  const holdings = filtered.slice(startIndex, startIndex + query.count);
  return {
    symbol: snapshot.symbol,
    fundName: snapshot.fundName,
    expenseRatioPercent: snapshot.expenseRatioPercent,
    totalHoldings: snapshot.totalHoldings,
    asOfDate: snapshot.asOfDate,
    source: snapshot.source,
    sectors: snapshot.sectors,
    countries: snapshot.countries,
    start: query.start,
    count: query.count,
    query: query.query,
    matchedHoldings: filtered.length,
    holdings,
  };
}

export async function fetchEtfHoldingsJson(
  query: EtfHoldingsQuery,
  fetcher: typeof fetch = fetch,
  snapshot?: EtfHoldingsSnapshot,
): Promise<string> {
  const loaded = snapshot ?? await loadEtfHoldingsSnapshot(query.symbol, fetcher);
  return JSON.stringify(pageEtfHoldings(loaded, query));
}
