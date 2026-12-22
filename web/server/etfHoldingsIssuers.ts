import { readXlsxSheetRows } from "./etfHoldingsXlsx.ts";
import {
  EtfHoldingsRequestError,
  MAX_ISSUER_BYTES,
  aggregateCountryWeights,
  aggregateNamedWeights,
  asFiniteNumber,
  asTrimmed,
  calendarDate,
  cleanTicker,
  countryName,
  fetchBytes,
  fetchText,
  headerIndex,
  parseCsv,
  parseJson,
  record,
  type EtfHoldingRow,
  type IssuerHoldingsSnapshot,
} from "./etfHoldingsShared.ts";

const INVESCO_HEADERS = { Referer: "https://www.invesco.com/" };
const MONTH_DAY_YEAR = /([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})/;

interface SectorHolding extends Omit<EtfHoldingRow, "rank"> {
  sector?: string | null;
}

function holding(partial: {
  ticker?: unknown;
  name: unknown;
  weight: unknown;
  shares?: unknown;
  marketValue?: unknown;
  isin?: unknown;
  cusip?: unknown;
  country?: unknown;
  sector?: unknown;
}): SectorHolding | null {
  const name = asTrimmed(partial.name);
  const weight = asFiniteNumber(partial.weight);
  if (!name || weight === null) return null;
  const countryRaw = asTrimmed(partial.country);
  return {
    ticker: cleanTicker(partial.ticker),
    name,
    weightPercent: weight,
    sharesHeld: asFiniteNumber(partial.shares),
    marketValueUsd: asFiniteNumber(partial.marketValue),
    isin: cleanTicker(partial.isin),
    cusip: cleanTicker(partial.cusip),
    country: countryRaw ? countryName(countryRaw) : null,
    sector: asTrimmed(partial.sector),
  };
}

function finishIssuer(
  source: IssuerHoldingsSnapshot["source"],
  rows: SectorHolding[],
  meta: { fundName: string | null; expenseRatioPercent: number | null; asOfDate: string | null },
): IssuerHoldingsSnapshot | null {
  if (rows.length === 0) return null;
  const sectors = aggregateNamedWeights(rows, (row) => ("sector" in row ? row.sector ?? null : null));
  return {
    ...meta,
    source,
    holdings: rows,
    sectors,
    countries: aggregateCountryWeights(rows),
  };
}

export function parseInvescoCatalog(payload: unknown): Map<string, {
  cusip: string;
  fundName: string | null;
  expenseRatioPercent: number | null;
}> {
  const map = new Map<string, { cusip: string; fundName: string | null; expenseRatioPercent: number | null }>();
  if (!record(payload) || !record(payload.response) || !Array.isArray(payload.response.docs)) return map;
  for (const doc of payload.response.docs) {
    if (!record(doc)) continue;
    const ticker = asTrimmed(doc.ticker)?.toUpperCase();
    const cusip = asTrimmed(doc.cusip);
    if (!ticker || !cusip) continue;
    map.set(ticker, {
      cusip,
      fundName: asTrimmed(doc.accountName),
      expenseRatioPercent: asFiniteNumber(doc.totalExpenseRatio),
    });
  }
  return map;
}

export function parseInvescoHoldings(payload: unknown): {
  asOfDate: string | null;
  holdings: SectorHolding[];
} | null {
  if (!record(payload) || !Array.isArray(payload.holdings)) return null;
  const holdings: SectorHolding[] = [];
  for (const row of payload.holdings) {
    if (!record(row)) continue;
    const parsed = holding({
      ticker: row.ticker,
      name: row.issuerName ?? row.name,
      weight: row.percentageOfTotalNetAssets,
      shares: row.units,
      marketValue: row.marketValueBase ?? row.marketValue,
      cusip: row.cusip,
      country: row.country,
    });
    if (parsed) holdings.push(parsed);
  }
  return {
    asOfDate: calendarDate(payload.effectiveBusinessDate) ?? calendarDate(payload.effectiveDate),
    holdings,
  };
}

export function parseIsharesScreener(payload: unknown, symbol: string): {
  productId: string;
  fundName: string | null;
  expenseRatioPercent: number | null;
} | null {
  if (!record(payload)) return null;
  const wanted = symbol.toUpperCase();
  for (const [productId, row] of Object.entries(payload)) {
    if (!record(row)) continue;
    const ticker = asTrimmed(row.localExchangeTicker)?.toUpperCase();
    if (ticker !== wanted) continue;
    const ter = record(row.ter) ? asFiniteNumber(row.ter.r) ?? asFiniteNumber(row.ter.d) : asFiniteNumber(row.ter);
    return {
      productId: asTrimmed(row.portfolioId) ?? productId,
      fundName: asTrimmed(row.fundName),
      expenseRatioPercent: ter,
    };
  }
  return null;
}

export function parseIsharesHoldingsCsv(csv: string): {
  fundName: string | null;
  asOfDate: string | null;
  holdings: SectorHolding[];
} | null {
  const rows = parseCsv(csv);
  if (rows.length < 3) return null;
  const fundName = asTrimmed(rows[0]?.[0] ?? null);
  const asOfLine = rows.find((row) => /holdings as of/i.test(row[0] ?? "")) ?? [];
  const asOfDate = calendarDate(asOfLine[1] ?? asOfLine[0] ?? null)
    ?? calendarDate(MONTH_DAY_YEAR.exec(asOfLine.join(" "))?.[0] ?? null);
  const headerRow = rows.findIndex((row) => headerIndex(row, ["Name"]) >= 0 && (
    headerIndex(row, ["Weight (%)", "Market Weight", "Weight"]) >= 0
  ));
  if (headerRow < 0) return null;
  const headers = rows[headerRow] ?? [];
  const tickerIdx = headerIndex(headers, ["Ticker"]);
  const nameIdx = headerIndex(headers, ["Name"]);
  const weightIdx = headerIndex(headers, ["Weight (%)", "Market Weight", "Weight"]);
  const sharesIdx = headerIndex(headers, ["Quantity", "Shares"]);
  const valueIdx = headerIndex(headers, ["Market Value"]);
  const isinIdx = headerIndex(headers, ["ISIN"]);
  const cusipIdx = headerIndex(headers, ["CUSIP"]);
  const countryIdx = headerIndex(headers, ["Location", "Country"]);
  const sectorIdx = headerIndex(headers, ["Sector"]);
  if (nameIdx < 0 || weightIdx < 0) return null;
  const holdings: SectorHolding[] = [];
  for (const row of rows.slice(headerRow + 1)) {
    const parsed = holding({
      ticker: tickerIdx >= 0 ? row[tickerIdx] : null,
      name: row[nameIdx] ?? "",
      weight: row[weightIdx],
      shares: sharesIdx >= 0 ? row[sharesIdx] : null,
      marketValue: valueIdx >= 0 ? row[valueIdx] : null,
      isin: isinIdx >= 0 ? row[isinIdx] : null,
      cusip: cusipIdx >= 0 ? row[cusipIdx] : null,
      country: countryIdx >= 0 ? row[countryIdx] : null,
      sector: sectorIdx >= 0 ? row[sectorIdx] : null,
    });
    if (parsed) holdings.push(parsed);
  }
  return holdings.length > 0 ? { fundName, asOfDate, holdings } : null;
}

export function parseSpdrHoldingsRows(rows: readonly (readonly string[])[]): {
  fundName: string | null;
  asOfDate: string | null;
  holdings: SectorHolding[];
} | null {
  let fundName: string | null = null;
  let asOfDate: string | null = null;
  let headerRow = -1;
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index] ?? [];
    const label = (row[0] ?? "").trim().toLowerCase();
    if (label.startsWith("fund name")) fundName = asTrimmed(row[1] ?? null);
    if (label.startsWith("holdings")) asOfDate = calendarDate(row[1] ?? row[0] ?? null);
    if (headerIndex(row, ["Name"]) >= 0 && headerIndex(row, ["Ticker", "Identifier"]) >= 0) {
      headerRow = index;
      break;
    }
  }
  if (headerRow < 0) return null;
  const headers = rows[headerRow] ?? [];
  const nameIdx = headerIndex(headers, ["Name"]);
  const tickerIdx = headerIndex(headers, ["Ticker"]);
  const idIdx = headerIndex(headers, ["Identifier", "CUSIP"]);
  const weightIdx = headerIndex(headers, ["Weight"]);
  const sharesIdx = headerIndex(headers, ["Shares Held", "Shares"]);
  const sectorIdx = headerIndex(headers, ["Sector"]);
  if (nameIdx < 0 || weightIdx < 0) return null;
  const holdings: SectorHolding[] = [];
  for (const row of rows.slice(headerRow + 1)) {
    const name = row[nameIdx] ?? "";
    if (!name) continue;
    const parsed = holding({
      ticker: tickerIdx >= 0 ? row[tickerIdx] : null,
      name,
      weight: row[weightIdx],
      shares: sharesIdx >= 0 ? row[sharesIdx] : null,
      cusip: idIdx >= 0 ? row[idIdx] : null,
      sector: sectorIdx >= 0 ? row[sectorIdx] : null,
    });
    if (parsed) holdings.push(parsed);
  }
  return holdings.length > 0 ? { fundName, asOfDate, holdings } : null;
}

export function parseSchwabHoldingsCsv(csv: string): {
  asOfDate: string | null;
  holdings: SectorHolding[];
} | null {
  const rows = parseCsv(csv);
  const headerRow = rows.findIndex((row) => headerIndex(row, ["Symbol"]) >= 0 && headerIndex(row, ["Name"]) >= 0);
  if (headerRow < 0) return null;
  const headers = rows[headerRow] ?? [];
  const dateIdx = headerIndex(headers, ["As-Of-Date", "As of Date"]);
  const tickerIdx = headerIndex(headers, ["Symbol"]);
  const nameIdx = headerIndex(headers, ["Name"]);
  const weightIdx = headerIndex(headers, ["Percent of Assets", "% of Assets"]);
  const sharesIdx = headerIndex(headers, ["Quantity"]);
  const countryIdx = headerIndex(headers, ["Country"]);
  const sectorIdx = headerIndex(headers, ["Sector"]);
  if (nameIdx < 0 || weightIdx < 0) return null;
  const holdings: SectorHolding[] = [];
  let asOfDate: string | null = null;
  for (const row of rows.slice(headerRow + 1)) {
    const name = row[nameIdx] ?? "";
    if (!name || /^holdings may include/i.test(name)) break;
    if (!asOfDate && dateIdx >= 0) asOfDate = calendarDate(row[dateIdx] ?? null);
    const parsed = holding({
      ticker: tickerIdx >= 0 ? row[tickerIdx] : null,
      name,
      weight: row[weightIdx],
      shares: sharesIdx >= 0 ? row[sharesIdx] : null,
      country: countryIdx >= 0 ? row[countryIdx] : null,
      sector: sectorIdx >= 0 ? row[sectorIdx] : null,
    });
    if (parsed) holdings.push(parsed);
  }
  return holdings.length > 0 ? { asOfDate, holdings } : null;
}

export function parseStockAnalysisHoldings(html: string): {
  fundName: string | null;
  holdings: SectorHolding[];
} | null {
  const title = /<title>([^<]+)<\/title>/i.exec(html)?.[1] ?? "";
  const fundName = asTrimmed(title.replace(/\s+Holdings List.*$/i, "").replace(/\s+\|\s+StockAnalysis.*$/i, ""));
  const holdings: SectorHolding[] = [];
  const rows = html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi);
  for (const row of rows) {
    const block = row[1] ?? "";
    const ticker = /href="\/stocks\/[^"]+\/">([A-Z0-9.-]+)<\/a>/i.exec(block)?.[1] ?? null;
    const name = /<td class="slw[^"]*">([^<]+)<\/td>/i.exec(block)?.[1] ?? null;
    const weight = /<td\b[^>]*>([0-9.]+%)<\/td>/i.exec(block)?.[1] ?? null;
    const parsed = holding({ ticker, name, weight });
    if (parsed) holdings.push(parsed);
  }
  return holdings.length > 0 ? { fundName, holdings } : null;
}

export function parseSpdrGoldPage(html: string, symbol: string): IssuerHoldingsSnapshot | null {
  const decoded = html.replace(/&#34;/g, '"').replace(/&amp;/g, "&");
  const expense = /"label"\s*:\s*"Expense Ratio"\s*,\s*"value"\s*:\s*"([0-9.]+)%"/.exec(decoded)
    ?? /Expense Ratio[^0-9]{0,40}([0-9.]+)%/.exec(decoded);
  const asOf = /"nav"\s*:\s*\{[^}]*"asOfDate"\s*:\s*"as of ([^"]+)"/i.exec(decoded)
    ?? /as of ([A-Za-z]{3} \d{1,2} \d{4})/i.exec(decoded);
  const title = /<title>([^<]+)<\/title>/i.exec(html)?.[1] ?? `${symbol} gold shares`;
  const fundName = asTrimmed(title.replace(/^[A-Z]+:\s*/, ""));
  return {
    fundName,
    expenseRatioPercent: expense ? asFiniteNumber(expense[1]) : null,
    asOfDate: asOf ? calendarDate(asOf[1].replace(/(\d{1,2}) (\d{4})$/, "$1, $2")) ?? calendarDate(asOf[1]) : null,
    source: "SPDR",
    holdings: [{
      ticker: null,
      name: "Gold bullion",
      weightPercent: 100,
      sharesHeld: null,
      marketValueUsd: null,
      isin: null,
      cusip: null,
      country: null,
    }],
    sectors: [],
    countries: [],
  };
}

async function loadInvescoSnapshot(symbol: string, fetcher: typeof fetch): Promise<IssuerHoldingsSnapshot | null> {
  const catalogResponse = await fetchText(
    "https://dng-api.invesco.com/product/search?fq=countryCode:%22US%22&fq=language:%22en_us%22&fq=accountType:%22ETF%22&fq=contentType:%22Product%22&fq=shareClassStatus:%22open%22&q=_suggest_:*&fl=ticker,cusip,accountName,totalExpenseRatio,url&rows=1000&start=0",
    fetcher,
    { accept: "application/json", limit: MAX_ISSUER_BYTES, label: "Invesco fund catalog", headers: INVESCO_HEADERS },
  );
  if (catalogResponse.status !== 200) return null;
  const fund = parseInvescoCatalog(parseJson(catalogResponse.body, "Invesco fund catalog")).get(symbol);
  if (!fund) return null;
  const holdingsResponse = await fetchText(
    `https://dng-api.invesco.com/cache/v1/accounts/en_US/shareclasses/${encodeURIComponent(fund.cusip)}/holdings/fund?idType=cusip&productType=ETF`,
    fetcher,
    { accept: "application/json", limit: MAX_ISSUER_BYTES, label: "Invesco holdings", headers: INVESCO_HEADERS },
  );
  if (holdingsResponse.status !== 200) return null;
  const parsed = parseInvescoHoldings(parseJson(holdingsResponse.body, "Invesco holdings"));
  if (!parsed) return null;
  return finishIssuer("Invesco", parsed.holdings, {
    fundName: fund.fundName,
    expenseRatioPercent: fund.expenseRatioPercent,
    asOfDate: parsed.asOfDate,
  });
}

async function loadIsharesSnapshot(symbol: string, fetcher: typeof fetch): Promise<IssuerHoldingsSnapshot | null> {
  const screenerResponse = await fetchText(
    "https://www.ishares.com/us/product-screener/product-screener-v3.1.jsn?dcrPath=/templatedata/config/product-screener-v3/data/en/us-ishares/ishares-product-screener-backend-config&siteEntryPassthrough=true",
    fetcher,
    { accept: "application/json", limit: MAX_ISSUER_BYTES, label: "iShares product screener" },
  );
  if (screenerResponse.status !== 200) return null;
  const fund = parseIsharesScreener(parseJson(screenerResponse.body, "iShares product screener"), symbol);
  if (!fund) return null;
  const csvResponse = await fetchText(
    `https://www.ishares.com/us/products/${encodeURIComponent(fund.productId)}/fund/latest-holdings.csv`,
    fetcher,
    { accept: "text/csv, text/plain, */*", limit: MAX_ISSUER_BYTES, label: "iShares holdings CSV" },
  );
  if (csvResponse.status !== 200 || csvResponse.body.trimStart().startsWith("<")) return null;
  const parsed = parseIsharesHoldingsCsv(csvResponse.body);
  if (!parsed) return null;
  return finishIssuer("iShares", parsed.holdings, {
    fundName: parsed.fundName ?? fund.fundName,
    expenseRatioPercent: fund.expenseRatioPercent,
    asOfDate: parsed.asOfDate,
  });
}

const SPDR_TICKER_ALIASES: Record<string, string[]> = {
  SPLG: ["SPYM", "SPLG"],
};

async function loadSpdrWorkbook(ticker: string, fetcher: typeof fetch): Promise<IssuerHoldingsSnapshot | null> {
  const workbook = await fetchBytes(
    `https://www.ssga.com/library-content/products/fund-data/etfs/us/holdings-daily-us-en-${encodeURIComponent(ticker.toLowerCase())}.xlsx`,
    fetcher,
    {
      accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/octet-stream, */*",
      limit: MAX_ISSUER_BYTES,
      label: "SPDR holdings workbook",
    },
  );
  if (workbook.status === 200 && workbook.body.length > 4 && workbook.body[0] === 0x50 && workbook.body[1] === 0x4b) {
    const parsed = parseSpdrHoldingsRows(await readXlsxSheetRows(workbook.body));
    if (parsed) {
      return finishIssuer("SPDR", parsed.holdings, {
        fundName: parsed.fundName,
        expenseRatioPercent: null,
        asOfDate: parsed.asOfDate,
      });
    }
  }
  return null;
}

async function loadSpdrSnapshot(symbol: string, fetcher: typeof fetch): Promise<IssuerHoldingsSnapshot | null> {
  for (const candidate of SPDR_TICKER_ALIASES[symbol] ?? [symbol]) {
    const snapshot = await loadSpdrWorkbook(candidate, fetcher);
    if (snapshot) return snapshot;
  }
  if (symbol === "GLD" || symbol === "GLDM") {
    const page = await fetchText(
      `https://www.ssga.com/us/en/intermediary/etfs/spdr-gold-shares-${symbol.toLowerCase()}`,
      fetcher,
      { accept: "text/html, */*", limit: MAX_ISSUER_BYTES, label: "SPDR gold fund page" },
    );
    if (page.status === 200) return parseSpdrGoldPage(page.body, symbol);
  }
  return null;
}

async function loadSchwabSnapshot(symbol: string, fetcher: typeof fetch): Promise<IssuerHoldingsSnapshot | null> {
  const page = await fetchText(
    `https://www.schwabassetmanagement.com/products/${symbol.toLowerCase()}`,
    fetcher,
    { accept: "text/html, */*", limit: MAX_ISSUER_BYTES, label: "Schwab fund page" },
  );
  if (page.status !== 200) return null;
  const href = new RegExp(
    `/sites/g/files/[^"'\\s]+/product_files/${symbol}/[^"'\\s]*FundHoldings[^"'\\s]*\\.CSV`,
    "i",
  ).exec(page.body)?.[0];
  if (!href) return null;
  const csvResponse = await fetchText(`https://www.schwabassetmanagement.com${href}`, fetcher, {
    accept: "text/csv, text/plain, */*",
    limit: MAX_ISSUER_BYTES,
    label: "Schwab holdings CSV",
  });
  if (csvResponse.status !== 200) return null;
  const parsed = parseSchwabHoldingsCsv(csvResponse.body);
  if (!parsed) return null;
  const expense = /Total Expense Ratio[^0-9]{0,40}([0-9.]+)%/i.exec(page.body);
  const name = /<title>([^<]+)<\/title>/i.exec(page.body)?.[1] ?? null;
  return finishIssuer("Schwab", parsed.holdings, {
    fundName: asTrimmed(name?.split("|")[0] ?? null),
    expenseRatioPercent: expense ? asFiniteNumber(expense[1]) : null,
    asOfDate: parsed.asOfDate,
  });
}

async function loadStockAnalysisSnapshot(symbol: string, fetcher: typeof fetch): Promise<IssuerHoldingsSnapshot | null> {
  const page = await fetchText(
    `https://stockanalysis.com/etf/${symbol.toLowerCase()}/holdings/`,
    fetcher,
    { accept: "text/html, */*", limit: MAX_ISSUER_BYTES, label: "StockAnalysis holdings" },
  );
  if (page.status !== 200) return null;
  const parsed = parseStockAnalysisHoldings(page.body);
  if (!parsed) return null;
  return finishIssuer("StockAnalysis", parsed.holdings, {
    fundName: parsed.fundName,
    expenseRatioPercent: null,
    asOfDate: null,
  });
}

export async function loadIssuerHoldingsSnapshot(
  symbol: string,
  fetcher: typeof fetch,
): Promise<IssuerHoldingsSnapshot | null> {
  const loaders = [
    loadSpdrSnapshot,
    loadInvescoSnapshot,
    loadIsharesSnapshot,
    loadSchwabSnapshot,
    loadStockAnalysisSnapshot,
  ];
  for (const load of loaders) {
    try {
      const snapshot = await load(symbol, fetcher);
      if (snapshot && snapshot.holdings.length > 0) return snapshot;
    } catch (error) {
      if (error instanceof EtfHoldingsRequestError && error.status === 502 && /size limit/.test(error.message)) {
        throw error;
      }
      // Try the next public issuer or fallback source.
    }
  }
  return null;
}
