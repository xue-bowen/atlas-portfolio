import { describe, expect, it, vi } from "vitest";
import {
  loadIssuerHoldingsSnapshot,
  parseInvescoCatalog,
  parseInvescoHoldings,
  parseIsharesHoldingsCsv,
  parseIsharesScreener,
  parseSchwabHoldingsCsv,
  parseSpdrGoldPage,
  parseSpdrHoldingsRows,
  parseStockAnalysisHoldings,
} from "./etfHoldingsIssuers";
import { loadEtfHoldingsSnapshot } from "./etfHoldingsRequest";
import { parseCsv } from "./etfHoldingsShared";
import { parseSheetRows, parseSharedStrings, readXlsxSheetRows } from "./etfHoldingsXlsx";

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function storedZip(files: Record<string, string>): Uint8Array {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const data = encoder.encode(content);
    const crc = crc32(data);
    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(8, 0, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, data.length, true);
    localView.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    const central = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, data.length, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(8, locals.length, true);
  eocdView.setUint16(10, locals.length, true);
  eocdView.setUint32(12, centralSize, true);
  eocdView.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + 22);
  let cursor = 0;
  for (const part of [...locals, ...centrals, eocd]) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

const invescoCatalog = {
  response: {
    docs: [{
      ticker: "QQQ",
      cusip: "46090E103",
      accountName: "Invesco QQQ Trust, Series 1",
      totalExpenseRatio: "0.18",
    }],
  },
};

const invescoHoldings = {
  effectiveBusinessDate: "2026-12-18",
  holdings: [
    { ticker: "AAPL", issuerName: "Apple Inc", units: 10, percentageOfTotalNetAssets: 8.17, cusip: "037833100" },
    { ticker: "MSFT", issuerName: "Microsoft Corp", units: 8, percentageOfTotalNetAssets: 5.56, cusip: "594918104" },
  ],
};

const ivvCsv = `iShares Core S&P 500 ETF
Fund Holdings as of,"Dec 18, 2026"
Inception Date,"May 15, 2000"

Ticker,Name,Sector,Asset Class,Market Value,Weight (%),Quantity,Location,ISIN,CUSIP
"AAPL","APPLE","Information Technology","Equity","1","7.79","10","United States","US0378331005","037833100"
"MSFT","MICROSOFT","Information Technology","Equity","1","5.40","8","United States","US5949181045","594918104"
`;

const schwabCsv = `As-Of-Date,Symbol,Quantity,Percent of Assets,Name,Country,Sector
2026-12-09,PG,10,4.71,PROCTER & GAMBLE,US,Consumer Staples
2026-12-09,TXN,8,4.40,TEXAS INSTRUMENT,US,Information Technology
`;

const stockAnalysisHtml = `
<html><head><title>SCHD Holdings List - Schwab US Dividend Equity ETF | StockAnalysis</title></head>
<body>
<table>
<tr><td>1</td><td class="sym"><a href="/stocks/pg/">PG</a></td><td class="slw">Procter & Gamble</td><td>4.75%</td></tr>
<tr><td>2</td><td class="sym"><a href="/stocks/txn/">TXN</a></td><td class="slw">Texas Instruments</td><td>4.34%</td></tr>
</table>
</body></html>
`;

describe("issuer holdings parsers", () => {
  it("parses Invesco catalog metadata and holdings JSON", () => {
    expect(parseInvescoCatalog(invescoCatalog).get("QQQ")).toEqual({
      cusip: "46090E103",
      fundName: "Invesco QQQ Trust, Series 1",
      expenseRatioPercent: 0.18,
    });
    const parsed = parseInvescoHoldings(invescoHoldings);
    expect(parsed?.asOfDate).toBe("2026-12-18");
    expect(parsed?.holdings[0]).toMatchObject({ ticker: "AAPL", weightPercent: 8.17, cusip: "037833100" });
  });

  it("parses iShares screener rows and both equity and bond CSV layouts", () => {
    expect(parseIsharesScreener({
      239726: {
        localExchangeTicker: "IVV",
        portfolioId: 239726,
        fundName: "iShares Core S&P 500 ETF",
        ter: { d: "0.03", r: 0.03 },
      },
    }, "IVV")).toEqual({
      productId: "239726",
      fundName: "iShares Core S&P 500 ETF",
      expenseRatioPercent: 0.03,
    });
    const equity = parseIsharesHoldingsCsv(ivvCsv);
    expect(equity?.fundName).toBe("iShares Core S&P 500 ETF");
    expect(equity?.asOfDate).toBe("2026-12-18");
    expect(equity?.holdings[0]).toMatchObject({ ticker: "AAPL", weightPercent: 7.79, country: "United States" });
    const bonds = parseIsharesHoldingsCsv(`iShares 0-3 Month Treasury Bond ETF
Fund Holdings as of,"Dec 18, 2026"

Name,Sector,Asset Class,Market Value,Weight (%),CUSIP,ISIN,Location
"TREASURY BILL","Cash and/or Derivatives","Cash","1","9.43","912797WG8","US912797WG82","United States"
`);
    expect(bonds?.holdings[0]).toMatchObject({ ticker: null, name: "TREASURY BILL", cusip: "912797WG8", weightPercent: 9.43 });
    const withBlackrock = parseIsharesHoldingsCsv(`iShares Core S&P 500 ETF
Fund Holdings as of,"Dec 18, 2026"

Ticker,Name,Sector,Weight (%),Location
"AAPL","APPLE","Information Technology","7.79","United States"
"BLK","BLACKROCK","Financials","0.25","United States"
"MSFT","MICROSOFT","Information Technology","5.40","United States"

"Holdings subject to change."
`);
    expect(withBlackrock?.holdings.map((row) => row.ticker)).toEqual(["AAPL", "BLK", "MSFT"]);
  });

  it("parses SPDR workbook rows, Schwab CSV, StockAnalysis HTML, and a gold-trust page", async () => {
    const sheet = parseSpdrHoldingsRows([
      ["Fund Name:", "State Street SPDR S&P 500 ETF Trust"],
      ["Ticker Symbol:", "SPY"],
      ["Holdings:", "As of 18-Dec-2026"],
      ["Name", "Ticker", "Identifier", "SEDOL", "Weight", "Sector", "Shares Held"],
      ["APPLE INC", "AAPL", "037833100", "2046251", "7.80", "-", "100"],
      ["CASH", "-", "-", "-", "0.10", "-", "1"],
    ]);
    expect(sheet).toMatchObject({
      fundName: "State Street SPDR S&P 500 ETF Trust",
      asOfDate: "2026-12-18",
    });
    expect(sheet?.holdings.map((row) => row.ticker)).toEqual(["AAPL", null]);

    const shared = parseSharedStrings(`<sst><si><t>Name</t></si><si><t>APPLE INC</t></si></sst>`);
    expect(shared).toEqual(["Name", "APPLE INC"]);
    expect(parseSheetRows(
      `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>`,
      shared,
    )).toEqual([["Name"]]);

    const workbook = storedZip({
      "xl/sharedStrings.xml": `<sst><si><t>Fund Name:</t></si><si><t>SPDR S&amp;P 500</t></si><si><t>Holdings:</t></si><si><t>As of 18-Dec-2026</t></si><si><t>Name</t></si><si><t>Ticker</t></si><si><t>Weight</t></si><si><t>APPLE INC</t></si><si><t>AAPL</t></si></sst>`,
      "xl/worksheets/sheet1.xml": `<worksheet><sheetData>
        <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
        <row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c></row>
        <row r="3"><c r="A3" t="s"><v>4</v></c><c r="B3" t="s"><v>5</v></c><c r="C3" t="s"><v>6</v></c></row>
        <row r="4"><c r="A4" t="s"><v>7</v></c><c r="B4" t="s"><v>8</v></c><c r="C4"><v>7.8</v></c></row>
      </sheetData></worksheet>`,
    });
    const rows = await readXlsxSheetRows(workbook);
    expect(parseSpdrHoldingsRows(rows)?.holdings[0]).toMatchObject({ ticker: "AAPL", weightPercent: 7.8 });

    expect(parseSchwabHoldingsCsv(schwabCsv)?.holdings[0]).toMatchObject({
      ticker: "PG", weightPercent: 4.71, country: "United States",
    });
    expect(parseStockAnalysisHoldings(stockAnalysisHtml)?.holdings.map((row) => row.ticker)).toEqual(["PG", "TXN"]);
    expect(parseSpdrGoldPage(
      `<title>GLD: SPDR Gold Shares</title>
       {"label":"Expense Ratio","value":"0.40%"}
       {"nav":{"label":"NAV","value":"$331.48","asOfDate":"as of Dec 21 2026"}}`,
      "GLD",
    )).toMatchObject({
      fundName: "SPDR Gold Shares",
      expenseRatioPercent: 0.4,
      asOfDate: "2026-12-21",
      holdings: [expect.objectContaining({ name: "Gold bullion", weightPercent: 100 })],
    });
    expect(parseCsv('"A, B",C')).toEqual([["A, B", "C"]]);
  });
});

describe("issuer holdings fetch cascade", () => {
  it("loads Invesco QQQ holdings after Vanguard misses", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("investor.vanguard.com")) return new Response("{}", { status: 404 });
      if (url.includes("ssga.com")) return new Response("missing", { status: 404 });
      if (url.includes("dng-api.invesco.com/product/search")) return new Response(JSON.stringify(invescoCatalog));
      if (url.includes("shareclasses/46090E103/holdings/fund")) return new Response(JSON.stringify(invescoHoldings));
      return new Response("unexpected " + url, { status: 500 });
    });
    const snapshot = await loadEtfHoldingsSnapshot("QQQ", fetcher as typeof fetch);
    expect(snapshot.source).toBe("Invesco");
    expect(snapshot.expenseRatioPercent).toBe(0.18);
    expect(snapshot.holdings[0]?.ticker).toBe("AAPL");
  });

  it("loads iShares IVV holdings from the screener and CSV", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("investor.vanguard.com") || url.includes("ssga.com") || url.includes("invesco.com")) {
        return new Response("missing", { status: 404 });
      }
      if (url.includes("product-screener-v3.1.jsn")) {
        return new Response(JSON.stringify({
          239726: { localExchangeTicker: "IVV", portfolioId: 239726, fundName: "iShares Core S&P 500 ETF", ter: { r: 0.03 } },
        }));
      }
      if (url.includes("/products/239726/fund/latest-holdings.csv")) return new Response(ivvCsv);
      return new Response("unexpected " + url, { status: 500 });
    });
    const snapshot = await loadIssuerHoldingsSnapshot("IVV", fetcher as typeof fetch);
    expect(snapshot?.source).toBe("iShares");
    expect(snapshot?.holdings).toHaveLength(2);
  });

  it("loads SPY from the SSGA workbook and SCHD from StockAnalysis when Schwab is blocked", async () => {
    const workbook = storedZip({
      "xl/sharedStrings.xml": `<sst><si><t>Fund Name:</t></si><si><t>SPDR S&amp;P 500</t></si><si><t>Holdings:</t></si><si><t>As of 18-Dec-2026</t></si><si><t>Name</t></si><si><t>Ticker</t></si><si><t>Weight</t></si><si><t>APPLE INC</t></si><si><t>AAPL</t></si></sst>`,
      "xl/worksheets/sheet1.xml": `<worksheet><sheetData>
        <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
        <row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c></row>
        <row r="3"><c r="A3" t="s"><v>4</v></c><c r="B3" t="s"><v>5</v></c><c r="C3" t="s"><v>6</v></c></row>
        <row r="4"><c r="A4" t="s"><v>7</v></c><c r="B4" t="s"><v>8</v></c><c r="C4"><v>7.8</v></c></row>
      </sheetData></worksheet>`,
    });
    const spyFetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("holdings-daily-us-en-spy.xlsx")) {
        return new Response(workbook, { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } });
      }
      return new Response("missing", { status: 404 });
    });
    expect((await loadIssuerHoldingsSnapshot("SPY", spyFetcher as typeof fetch))?.source).toBe("SPDR");

    const schdFetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("schwabassetmanagement.com")) return new Response("denied", { status: 403 });
      if (url.includes("stockanalysis.com/etf/schd/holdings")) return new Response(stockAnalysisHtml);
      return new Response("missing", { status: 404 });
    });
    const schd = await loadIssuerHoldingsSnapshot("SCHD", schdFetcher as typeof fetch);
    expect(schd?.source).toBe("StockAnalysis");
    expect(schd?.holdings[0]?.ticker).toBe("PG");
  });
});
