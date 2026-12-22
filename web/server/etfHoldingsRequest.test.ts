import { describe, expect, it, vi } from "vitest";
import {
  aggregateCountryWeights,
  fetchEtfHoldingsJson,
  loadEtfHoldingsSnapshot,
  pageEtfHoldings,
  parseEtfHoldingsQuery,
  parseMutualFundTickerMap,
  parseNportXml,
  parseSecSearchIndexCik,
  parseVanguardDiversification,
  parseVanguardHoldingsPage,
  parseVanguardProfile,
  EtfHoldingsRequestError,
} from "./etfHoldingsRequest";
import { rankHoldings } from "./etfHoldingsShared";

const vooProfile = {
  fundProfile: {
    ticker: "VOO",
    longName: "Vanguard S&P 500 ETF",
    expenseRatio: "0.0300",
    isETF: true,
  },
};

const vooDiversification = {
  country: {},
  sector: {
    currentAsOfDate: "2026-11-30T00:00:00-05:00",
    long: [{
      item: [
        { name: "Information Technology", currYrPct: "34.90" },
        { name: "Financials", currYrPct: "12.60" },
        { name: "Other", currYrPct: "0.00" },
      ],
    }],
  },
};

const vxusDiversification = {
  country: {
    currentAsOfDate: "2026-11-30T00:00:00-05:00",
    item: [
      { name: "Japan                    ", currYrPct: "15.8" },
      { name: "United Kingdom           ", currYrPct: "8.6" },
    ],
  },
  sector: {},
};

function vanguardHoldings(rows: Array<Record<string, unknown>>, size = rows.length) {
  return {
    size,
    asOfDate: "2026-11-30T00:00:00-05:00",
    fund: { entity: rows },
  };
}

const apple = {
  ticker: "AAPL",
  longName: "Apple Inc.",
  percentWeight: "8.15",
  sharesHeld: "397729887",
  marketValue: 140796379998,
  isin: "US0378331005",
  cusip: "037833100",
};

const nvidia = {
  ticker: "NVDA",
  longName: "NVIDIA Corp.",
  percentWeight: "5.83",
  sharesHeld: "659516281",
  marketValue: 100609208666.55,
  isin: "US67066G1040",
  cusip: "67066G104",
};

const nportXml = `<?xml version="1.0"?>
<edgarSubmission xmlns="http://www.sec.gov/edgar/nport">
  <formData>
    <genInfo>
      <seriesName>Invesco QQQ Trust, Series 1</seriesName>
      <seriesId>S000101292</seriesId>
      <repPdDate>2026-09-30</repPdDate>
    </genInfo>
    <invstOrSecs>
      <invstOrSec>
        <name>Microsoft Corp</name>
        <title>Microsoft Corp</title>
        <cusip>594918104</cusip>
        <identifiers>
          <isin value="US5949181045"/>
          <ticker value="MSFT"/>
        </identifiers>
        <balance>100</balance>
        <valUSD>2000</valUSD>
        <pctVal>12.5</pctVal>
        <invCountry>US</invCountry>
      </invstOrSec>
      <invstOrSec>
        <name>ASML Holding NV</name>
        <cusip>N07059210</cusip>
        <balance>10</balance>
        <valUSD>500</valUSD>
        <pctVal>3.1</pctVal>
        <invCountry>NL</invCountry>
      </invstOrSec>
      <invstOrSec>
        <name>Apple Inc</name>
        <cusip>037833100</cusip>
        <identifiers>
          <ticker value="AAPL"/>
        </identifiers>
        <balance>50</balance>
        <valUSD>1500</valUSD>
        <pctVal>9.4</pctVal>
        <invCountry>US</invCountry>
      </invstOrSec>
    </invstOrSecs>
  </formData>
</edgarSubmission>`;

describe("ETF holdings parsers", () => {
  it("reads Vanguard profile, sector diversification, and paginated holdings", () => {
    expect(parseVanguardProfile(vooProfile, "VOO")).toEqual({
      fundName: "Vanguard S&P 500 ETF",
      expenseRatioPercent: 0.03,
    });
    expect(parseVanguardProfile({ response: "error calling upstream" }, "VOO")).toBeNull();
    expect(parseVanguardDiversification(vooDiversification)).toEqual({
      sectors: [
        { name: "Information Technology", weightPercent: 34.9 },
        { name: "Financials", weightPercent: 12.6 },
      ],
      countries: [],
      asOfDate: "2026-11-30",
    });
    expect(parseVanguardDiversification(vxusDiversification).countries).toEqual([
      { name: "Japan", weightPercent: 15.8 },
      { name: "United Kingdom", weightPercent: 8.6 },
    ]);
    const page = parseVanguardHoldingsPage(vanguardHoldings([apple, nvidia], 503));
    expect(page?.size).toBe(503);
    expect(page?.asOfDate).toBe("2026-11-30");
    expect(page?.holdings[0]).toMatchObject({ ticker: "AAPL", name: "Apple Inc.", weightPercent: 8.15 });
  });

  it("parses SEC N-PORT XML, sorts by weight, and aggregates country exposure", () => {
    const parsed = parseNportXml(nportXml);
    expect(parsed.seriesId).toBe("S000101292");
    expect(parsed.fundName).toBe("Invesco QQQ Trust, Series 1");
    expect(parsed.asOfDate).toBe("2026-09-30");
    expect(parsed.holdings.map((row) => row.ticker)).toEqual(["MSFT", "AAPL", null]);
    expect(parsed.holdings[0]).toMatchObject({
      name: "Microsoft Corp",
      weightPercent: 12.5,
      isin: "US5949181045",
      cusip: "594918104",
      country: "United States",
    });
    expect(aggregateCountryWeights(parsed.holdings)).toEqual([
      { name: "United States", weightPercent: 21.9 },
      { name: "Netherlands", weightPercent: 3.1 },
    ]);
  });

  it("maps SEC tickers, including a search-index fallback for SPY", () => {
    const map = parseMutualFundTickerMap({
      fields: ["cik", "seriesId", "classId", "symbol"],
      data: [[36405, "S000002839", "C000092055", "VOO"], [1067839, "S000101292", "C000271435", "QQQ"]],
    });
    expect(map.get("VOO")).toEqual({ cik: "0000036405", seriesId: "S000002839" });
    expect(map.get("QQQ")?.cik).toBe("0001067839");
    expect(parseSecSearchIndexCik({
      hits: { hits: [{ _id: "884394", _source: { tickers: "SPY", entity: "SPDR S&P 500 ETF TRUST (SPY)" } }] },
    }, "SPY")).toBe("0000884394");
  });

  it("validates query parameters and paginates or filters a snapshot", () => {
    expect(parseEtfHoldingsQuery(new URLSearchParams("symbol=voo"))).toEqual({
      symbol: "VOO", start: 1, count: 20, query: null,
    });
    expect(() => parseEtfHoldingsQuery(new URLSearchParams("symbol=VOO&count=500"))).toThrow(EtfHoldingsRequestError);
    expect(() => parseEtfHoldingsQuery(new URLSearchParams("symbol=VOO&url=https://evil.example"))).toThrow(/Only symbol/);
    const snapshot = {
      symbol: "VOO",
      fundName: "Vanguard S&P 500 ETF",
      expenseRatioPercent: 0.03,
      totalHoldings: 2,
      asOfDate: "2026-11-30",
      source: "Vanguard" as const,
      holdings: [
        { rank: 1, ticker: "AAPL", name: "Apple Inc.", weightPercent: 8.15, sharesHeld: 1, marketValueUsd: 1, isin: null, cusip: null, country: null },
        { rank: 2, ticker: "NVDA", name: "NVIDIA Corp.", weightPercent: 5.83, sharesHeld: 1, marketValueUsd: 1, isin: null, cusip: null, country: null },
      ],
      sectors: [],
      countries: [],
    };
    expect(pageEtfHoldings(snapshot, { symbol: "VOO", start: 2, count: 1, query: null }).holdings).toEqual([
      snapshot.holdings[1],
    ]);
    expect(pageEtfHoldings(snapshot, { symbol: "VOO", start: 1, count: 20, query: "apple" })).toMatchObject({
      matchedHoldings: 1,
      holdings: [snapshot.holdings[0]],
    });
  });

  it("sorts holdings by weight and assigns clean 1-based ranks across pages and search", () => {
    const ranked = rankHoldings([
      { ticker: "MSFT", name: "Microsoft Corp.", weightPercent: 5.71, sharesHeld: 1, marketValueUsd: 1, isin: null, cusip: null, country: null },
      { ticker: "AAPL", name: "Apple Inc.", weightPercent: 8.15, sharesHeld: 1, marketValueUsd: 1, isin: null, cusip: null, country: null },
      { ticker: "AMZN", name: "Amazon.com Inc.", weightPercent: 4.01, sharesHeld: 1, marketValueUsd: 1, isin: null, cusip: null, country: null },
      { ticker: "NVDA", name: "NVIDIA Corp.", weightPercent: 5.83, sharesHeld: 1, marketValueUsd: 1, isin: null, cusip: null, country: null },
    ]);
    expect(ranked.map((row) => [row.rank, row.ticker])).toEqual([
      [1, "AAPL"], [2, "NVDA"], [3, "MSFT"], [4, "AMZN"],
    ]);
    const snapshot = {
      symbol: "VOO",
      fundName: "Vanguard S&P 500 ETF",
      expenseRatioPercent: 0.03,
      totalHoldings: 4,
      asOfDate: "2026-11-30",
      source: "Vanguard" as const,
      holdings: ranked,
      sectors: [],
      countries: [],
    };
    expect(pageEtfHoldings(snapshot, { symbol: "VOO", start: 1, count: 2, query: null }).holdings.map((row) => row.rank)).toEqual([1, 2]);
    expect(pageEtfHoldings(snapshot, { symbol: "VOO", start: 3, count: 2, query: null }).holdings.map((row) => [row.rank, row.ticker])).toEqual([
      [3, "MSFT"], [4, "AMZN"],
    ]);
    expect(pageEtfHoldings(snapshot, { symbol: "VOO", start: 1, count: 20, query: "corp" }).holdings.map((row) => [row.rank, row.ticker])).toEqual([
      [1, "NVDA"], [2, "MSFT"],
    ]);
    expect(pageEtfHoldings(snapshot, { symbol: "VOO", start: 2, count: 2, query: "corp" }).holdings.map((row) => [row.rank, row.ticker])).toEqual([
      [2, "MSFT"],
    ]);
  });
});

describe("ETF holdings fetch cascade", () => {
  it("uses Vanguard when stock holdings are present and skips empty non-Vanguard pages", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/voo/profile")) return new Response(JSON.stringify(vooProfile));
      if (url.includes("/voo/diversification")) return new Response(JSON.stringify(vooDiversification));
      if (url.includes("/voo/portfolio-holding/stock")) {
        return new Response(JSON.stringify(vanguardHoldings([apple, nvidia], 2)));
      }
      return new Response("unexpected", { status: 500 });
    });
    const snapshot = await loadEtfHoldingsSnapshot("VOO", fetcher as typeof fetch);
    expect(snapshot.source).toBe("Vanguard");
    expect(snapshot.totalHoldings).toBe(2);
    expect(snapshot.holdings).toHaveLength(2);
    expect(snapshot.sectors[0]?.name).toBe("Information Technology");
    const page = JSON.parse(await fetchEtfHoldingsJson(
      { symbol: "VOO", start: 1, count: 1, query: null },
      fetcher as typeof fetch,
      snapshot,
    )) as { holdings: unknown[] };
    expect(page.holdings).toHaveLength(1);
  });

  it("loads Vanguard bond holdings when the stock book is empty", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/bnd/profile")) {
        return new Response(JSON.stringify({
          fundProfile: { ticker: "BND", longName: "Vanguard Total Bond Market ETF", expenseRatio: "0.0300" },
        }));
      }
      if (url.includes("/bnd/portfolio-holding/stock")) {
        return new Response(JSON.stringify({ size: 0, fund: { entity: [] } }));
      }
      if (url.includes("/bnd/portfolio-holding/bond")) {
        return new Response(JSON.stringify(vanguardHoldings([{
          ticker: "",
          longName: "United States Treasury Note",
          percentWeight: "1.31",
          sharesHeld: "0",
          marketValue: 100,
        }], 1)));
      }
      if (url.includes("/bnd/diversification")) {
        return new Response(JSON.stringify({ sector: {}, country: {} }));
      }
      return new Response("unexpected " + url, { status: 500 });
    });
    const snapshot = await loadEtfHoldingsSnapshot("BND", fetcher as typeof fetch);
    expect(snapshot.source).toBe("Vanguard");
    expect(snapshot.holdings[0]).toMatchObject({ ticker: null, name: "United States Treasury Note", weightPercent: 1.31 });
  });

  it("falls back to SEC N-PORT when Vanguard has a profile but no holdings", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("investor.vanguard.com/vmf/api/qqq/profile")) {
        return new Response(JSON.stringify({
          fundProfile: { ticker: "QQQ", longName: "Invesco QQQ Trust", expenseRatio: "0.1800" },
        }));
      }
      if (url.includes("investor.vanguard.com/vmf/api/qqq/portfolio-holding/stock")) {
        return new Response(JSON.stringify({ size: 0, fund: { entity: [] } }));
      }
      if (url.includes("company_tickers_mf.json")) {
        return new Response(JSON.stringify({
          fields: ["cik", "seriesId", "classId", "symbol"],
          data: [[1067839, "S000101292", "C000271435", "QQQ"]],
        }));
      }
      if (url.includes("efts.sec.gov") && url.includes("S000101292")) {
        return new Response(JSON.stringify({
          hits: { hits: [{ _source: { form: "NPORT-P", adsh: "0001067839-26-000035", ciks: ["0001067839"], file_date: "2026-11-30" } }] },
        }));
      }
      if (url.includes("data.sec.gov/submissions/CIK0001067839.json")) {
        return new Response(JSON.stringify({
          cik: "0001067839",
          filings: { recent: { form: ["NPORT-P"], accessionNumber: ["0001067839-26-000035"], filingDate: ["2026-11-30"] } },
        }));
      }
      if (url.includes("primary_doc.xml")) return new Response(nportXml);
      return new Response("unexpected " + url, { status: 500 });
    });
    const snapshot = await loadEtfHoldingsSnapshot("QQQ", fetcher as typeof fetch);
    expect(snapshot.source).toBe("SEC N-PORT");
    expect(snapshot.fundName).toBe("Invesco QQQ Trust, Series 1");
    expect(snapshot.holdings[0]?.ticker).toBe("MSFT");
    expect(snapshot.countries[0]).toEqual({ name: "United States", weightPercent: 21.9 });
  });

  it("returns a structured error when an SEC filing exceeds the size limit", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("investor.vanguard.com")) return new Response("{}", { status: 404 });
      if (url.includes("company_tickers_mf.json")) {
        return new Response(JSON.stringify({
          fields: ["cik", "seriesId", "classId", "symbol"],
          data: [[1067839, "S000101292", "C000271435", "QQQ"]],
        }));
      }
      if (url.includes("efts.sec.gov")) {
        return new Response(JSON.stringify({ hits: { hits: [] } }));
      }
      if (url.includes("submissions")) {
        return new Response(JSON.stringify({
          cik: "0001067839",
          filings: { recent: { form: ["NPORT-P"], accessionNumber: ["0001067839-26-000035"], filingDate: ["2026-11-30"] } },
        }));
      }
      if (url.includes("primary_doc.xml")) {
        return new Response("too big", { headers: { "content-length": "20000000" } });
      }
      return new Response("unexpected", { status: 500 });
    });
    await expect(loadEtfHoldingsSnapshot("QQQ", fetcher as typeof fetch)).rejects.toMatchObject({
      status: 502,
      message: "SEC N-PORT filing exceeds the size limit.",
    });
  });

  it("returns a clear error when issuer files miss and SEC is blocked", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("investor.vanguard.com")) return new Response("{}", { status: 404 });
      if (url.includes("company_tickers_mf.json")) return new Response("blocked", { status: 403 });
      return new Response("missing", { status: 404 });
    });
    await expect(loadEtfHoldingsSnapshot("SCHD", fetcher as typeof fetch)).rejects.toMatchObject({
      status: 502,
      message: "No public issuer holdings file covered this ETF, and the SEC fallback is blocked from this network (HTTP 403).",
    });
  });
});
