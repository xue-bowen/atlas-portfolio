import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider";
import type { Locale } from "../../i18n/locales";
import { calculateBalances } from "../../domain/calculateBalances";
import type { PositionSecurityMapping } from "../../domain/calculateHoldingsValuation";
import type { LedgerEvent } from "../../domain/ledger";
import type { SecurityQuote } from "../../domain/marketData";
import { calculateOptionsValuation } from "../../domain/options/calculateOptionsValuation";
import { calculatePortfolioValuation } from "../../domain/calculatePortfolioValuation";
import { buy, contract, trade, usdFunding } from "../../domain/options/testLedger";
import { OptionPositionsPanel } from "./OptionPositionsPanel";
import { OptionSettlementForm } from "./OptionSettlementForm";
import { OptionTradeForm } from "./OptionTradeForm";
import { OptionsValueTile } from "./OptionsValueTile";

const render = (node: ReactNode, locale: Locale) =>
  renderToStaticMarkup(<I18nProvider initialLocale={locale}>{node}</I18nProvider>);
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const mapping: PositionSecurityMapping = {
  positionSymbol: "XYZ",
  security: { symbol: "XYZ", exchange: "ANON", currency: "USD", assetType: "STOCK" },
};
const quote = {
  kind: "SECURITY_QUOTE",
  security: mapping.security,
  price: 51,
  marketTimestamp: "2026-12-03T21:00:00.000Z",
} as SecurityQuote;

const ledger: LedgerEvent[] = [
  ...usdFunding("2026-11-01", 5_000),
  buy("2026-11-01", "XYZ", 100, 40),
  trade("2026-11-02", "SELL_TO_OPEN", contract("XYZ", "2026-12-18", 55, "CALL"), 1, 1.1, 0.65),
  trade("2026-11-02", "SELL_TO_OPEN", contract("XYZ", "2026-12-18", 45, "PUT"), 2, 0.8, 1.3),
  trade("2026-11-03", "BUY_TO_OPEN", contract("XYZ", "2026-12-11", 50, "CALL"), 1, 2, 0.65),
];

function valuation(date = "2026-12-04") {
  const balances = calculateBalances(ledger);
  return calculateOptionsValuation({
    optionPositions: balances.optionPositions,
    stockPositions: balances.positions,
    usdCash: balances.usdCash,
    date,
    ledger,
    marks: [{ contractKey: balances.optionPositions[1].key, date: "2026-12-03", markUsd: 0.35, source: "MANUAL" }],
    securityMappings: [mapping],
    securityQuotes: [quote],
  });
}

const panel = (date?: string) => (
  <OptionPositionsPanel
    valuation={valuation(date)}
    valuationDate="2026-12-04"
    marks={[]}
    onSaveMark={async () => {}}
    onDeleteMark={async () => {}}
  />
);

describe("open option positions panel", () => {
  it("shows sides, coverage, mark sources and days to expiry in English", () => {
    const html = text(render(panel(), "en"));
    expect(html).toContain("Open option positions");
    expect(html).toContain("XYZ 2026-12-11 50 Call");
    expect(html).toContain("XYZ261218P00045000");
    expect(html).toContain("Covered");
    expect(html).toContain("Naked");
    expect(html).toContain("Manual 2026-12-03");
    expect(html).toContain("Trade price 2026-11-02");
    expect(html).toContain("7 d");
    expect(html).toContain("Short liability");
    expect(html).toContain("1 contract(s) expire within 7 days.");
  });

  it("is fully translated in Chinese with 认购/认沽", () => {
    const html = text(render(panel(), "zh-Hans"));
    expect(html).toContain("未平仓期权");
    expect(html).toContain("XYZ 2026-12-18 45 认沽");
    expect(html).toContain("XYZ 2026-12-11 50 认购");
    expect(html).toContain("卖方");
    expect(html).toContain("买方");
    expect(html).toContain("有备兑");
    expect(html).toContain("裸卖");
    expect(html).toContain("手动 2026-12-03");
    expect(html).toContain("卖方期权负债");
    expect(html).not.toMatch(/\b(Long|Short|Covered|Naked|Manual|Call|Put)\b/);
  });

  it("flags expired contracts and is hidden without option positions", () => {
    const html = text(render(panel("2026-12-12"), "en"));
    expect(html).toContain("Expired 1 d ago");
    expect(html).toContain("Intrinsic (estimate)");
    expect(html).toContain("past expiry");
    const empty = calculateOptionsValuation({
      optionPositions: [],
      stockPositions: [],
      usdCash: 0,
      date: "2026-12-04",
      ledger: [],
      marks: [],
      securityMappings: [],
      securityQuotes: [],
    });
    expect(
      render(<OptionPositionsPanel valuation={empty} valuationDate="2026-12-04" marks={[]} onSaveMark={async () => {}} onDeleteMark={async () => {}} />, "en"),
    ).toBe("");
  });

  it("shows the net option value tile", () => {
    const options = valuation();
    const portfolio = calculatePortfolioValuation({
      cashValuation: { totalCashValueCny: 0 } as never,
      holdingsValuation: { coveredMarketValueUsd: 0, totalMarketValueUsd: 0, totalPositionCount: 0 } as never,
      optionsValuation: options,
      usdCnyRate: 7,
    });
    const html = text(render(<OptionsValueTile valuation={options} portfolioValuation={portfolio} />, "zh-Hans"));
    expect(html).toContain("期权（净值）");
    expect(html).toContain("3 个未平仓合约");
  });
});

describe("option forms", () => {
  it("render the trade form in both languages", () => {
    const en = text(render(<OptionTradeForm ledger={ledger} initialDate="2026-12-04" onSave={async () => true} />, "en"));
    expect(en).toContain("Option trade");
    expect(en).toContain("Buy to open");
    expect(en).toContain("Sell to close");
    expect(en).toContain("Premium (USD per share)");
    const zh = text(render(<OptionTradeForm ledger={ledger} initialDate="2026-12-04" onSave={async () => true} />, "zh-Hans"));
    expect(zh).toContain("期权交易");
    expect(zh).toContain("买入开仓");
    expect(zh).toContain("卖出平仓");
    expect(zh).toContain("认购");
    expect(zh).toContain("认沽");
    expect(zh).toContain("权利金（每股美元）");
  });

  it("render the settlement form with a preview for a pre-selected contract", () => {
    const key = calculateBalances(ledger).optionPositions[1].key;
    const en = text(render(<OptionSettlementForm ledger={ledger} initialContractKey={key} onSave={async () => true} />, "en"));
    expect(en).toContain("Option expiration / exercise / assignment");
    expect(en).toContain("Expired worthless");
    expect(en).toContain("I was assigned (short)");
    expect(en).toContain("Realized option P/L");
    expect(en).toContain("+$158.70");
    const zh = text(render(<OptionSettlementForm ledger={ledger} initialContractKey={key} onSave={async () => true} />, "zh-Hans"));
    expect(zh).toContain("到期作废");
    expect(zh).toContain("我被指派（卖方）");
  });
});
