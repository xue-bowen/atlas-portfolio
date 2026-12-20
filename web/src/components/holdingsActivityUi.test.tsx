import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { HoldingsValuationPosition } from "../domain/calculateHoldingsValuation";
import type { LedgerEvent } from "../domain/ledger";
import { createI18n, I18nContext } from "../i18n/i18nContext";
import type { Locale } from "../i18n/locales";
import { HoldingActivityPanel } from "./HoldingActivityPanel";
import { HoldingsList } from "./HoldingsList";

const renderIn = (locale: Locale, element: ReactElement) =>
  renderToStaticMarkup(<I18nContext.Provider value={createI18n(locale)}>{element}</I18nContext.Provider>);

const usd = (value: number) => `$${value.toFixed(2)}`;
const accountId = "anonymous";

const voo: HoldingsValuationPosition = {
  symbol: "VOO",
  quantity: 2,
  costUsd: 200,
  averageCostUsd: 100,
  status: "VALUED",
  security: { symbol: "VOO", exchange: "NYSE ARCA", currency: "USD", assetType: "ETF" },
  quote: {
    kind: "SECURITY_QUOTE",
    security: { symbol: "VOO", exchange: "NYSE ARCA", currency: "USD", assetType: "ETF" },
    price: 110,
    marketTimestamp: "2026-01-09T21:00:00.000Z",
    fetchedAt: "2026-01-10T00:00:00.000Z",
    provider: "test",
    sourceInstitution: "test",
    isDelayed: true,
  },
  marketValueUsd: 220,
  unrealizedPnlUsd: 20,
};

const googl: HoldingsValuationPosition = {
  ...voo,
  symbol: "GOOGL",
  quantity: 3,
  costUsd: 540,
  averageCostUsd: 180,
  security: { symbol: "GOOGL", exchange: "NASDAQ", currency: "USD", assetType: "STOCK" },
  quote: {
    ...voo.quote,
    security: { symbol: "GOOGL", exchange: "NASDAQ", currency: "USD", assetType: "STOCK" },
    price: 190,
  },
  marketValueUsd: 570,
  unrealizedPnlUsd: 30,
};

const ledger: LedgerEvent[] = [
  { id: "buy-voo", occurredAt: "2026-01-02", accountId, type: "BUY", symbol: "VOO", quantity: 2, priceUsd: 100, feeUsd: 1, note: "First lot" },
  { id: "buy-googl", occurredAt: "2026-01-03", accountId, type: "BUY", symbol: "GOOGL", quantity: 4, priceUsd: 180, feeUsd: 0 },
  { id: "div", occurredAt: "2026-01-04", accountId, type: "DIVIDEND", symbol: "VOO", grossAmountUsd: 4, withholdingTaxUsd: 0 },
  { id: "sell-googl", occurredAt: "2026-01-05", accountId, type: "SELL", symbol: "GOOGL", quantity: 1, priceUsd: 190, feeUsd: 0.5, note: "Trim" },
  { id: "split", occurredAt: "2026-01-06", accountId: "anonymous", type: "STOCK_SPLIT", symbol: "VOO", newShares: 2, oldShares: 1 },
];

describe("HoldingsList", () => {
  it("makes each holding a collapsed expand button and keeps TradingView off the ticker", () => {
    const markup = renderIn("en", (
      <HoldingsList positions={[voo, googl]} ledger={ledger} quoteStates={{}} formatUsd={usd} />
    ));
    expect(markup).toContain('data-testid="holding-valuation-VOO"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain('aria-controls="holding-activity-VOO"');
    expect(markup).toContain('aria-label="Show activity for VOO"');
    expect(markup).toContain('class="holding-ticker">VOO</span>');
    expect(markup).toContain('data-testid="security-logo-VOO"');
    expect(markup).toContain('src="https://api.elbstream.com/logos/symbol/VOO"');
    expect(markup).toContain("holding-chevron");
    expect(markup).not.toContain("tradingview.com");
    expect(markup).not.toContain("Activity");
    expect(markup.match(/aria-expanded="false"/g)).toHaveLength(2);
  });

  it("labels the expand control in Chinese", () => {
    const markup = renderIn("zh-Hans", (
      <HoldingsList positions={[voo]} ledger={ledger} quoteStates={{}} formatUsd={usd} />
    ));
    expect(markup).toContain("显示 VOO 的交易记录");
    expect(markup).not.toContain("Show activity");
  });

  it("formats noisy share quantities in the holding row detail", () => {
    const noisy: HoldingsValuationPosition = {
      ...voo,
      quantity: 0.06595181818181818,
      averageCostUsd: 285.83,
    };
    const markup = renderIn("en", (
      <HoldingsList positions={[noisy]} ledger={ledger} quoteStates={{}} formatUsd={usd} />
    ));
    expect(markup).toContain("0.065952 · avg $285.83");
    expect(markup).not.toContain("0.06595181818181818");
  });
});

describe("HoldingActivityPanel", () => {
  it("shows newest share-changing VOO records, fees, notes, and the TradingView link", () => {
    const markup = renderIn("en", (
      <HoldingActivityPanel
        symbol="VOO"
        events={ledger}
        quantity={2}
        averageCostUsd={100}
        costUsd={200}
        tradingViewUrl="https://www.tradingview.com/symbols/AMEX-VOO/"
        formatUsd={usd}
      />
    ));
    expect(markup).toContain("Activity");
    expect(markup).toContain("2 shares · avg $100.00 · cost $200.00");
    expect(markup).toContain("View on TradingView");
    expect(markup).toContain("https://www.tradingview.com/symbols/AMEX-VOO/");
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain(">All</button>");
    expect(markup).toContain(">Purchases</button>");
    expect(markup.indexOf("Stock split")).toBeLessThan(markup.indexOf("Buy"));
    expect(markup).toContain("2 for 1");
    expect(markup).toContain("2 @ $100.00");
    expect(markup).toContain("$201.00");
    expect(markup).toContain("Fee $1.00");
    expect(markup).toContain("First lot");
    expect(markup).not.toContain("Dividend");
    expect(markup).not.toContain("GOOGL");
    expect(markup).not.toContain("Trim");
  });

  it("pages long activity lists and translates the panel into Chinese", () => {
    const many: LedgerEvent[] = Array.from({ length: 25 }, (_, index) => ({
      id: `buy-${index}`,
      occurredAt: `2026-02-${String(index + 1).padStart(2, "0")}`,
      accountId,
      type: "BUY" as const,
      symbol: "VOO",
      quantity: 1,
      priceUsd: 100,
      feeUsd: 0,
    }));
    const english = renderIn("en", (
      <HoldingActivityPanel
        symbol="VOO"
        events={many}
        quantity={25}
        averageCostUsd={100}
        costUsd={2500}
        formatUsd={usd}
      />
    ));
    expect(english.match(/holding-activity-row/g)).toHaveLength(20);
    expect(english).toContain("Showing 20 of 25 records");
    expect(english).toContain("Show 5 more");
    expect(english.indexOf("2026-02-25")).toBeLessThan(english.indexOf("2026-02-24"));

    const chinese = renderIn("zh-Hans", (
      <HoldingActivityPanel
        symbol="VOO"
        events={ledger}
        quantity={2}
        averageCostUsd={100}
        costUsd={200}
        formatUsd={usd}
      />
    ));
    expect(chinese).toContain("交易记录");
    expect(chinese).toContain("2 股 · 均价 $100.00 · 成本 $200.00");
    expect(chinese).toContain("全部");
    expect(chinese).toContain("买入");
    expect(chinese).toContain("拆股/并股");
    expect(chinese).toContain("1 股换 2 股");
    expect(chinese).toContain("手续费 $1.00");
    expect(chinese).not.toContain("Activity");
    expect(chinese).not.toContain("Purchases");
  });

  it("formats noisy share quantities in the activity summary and trade rows", () => {
    const noisyLedger: LedgerEvent[] = [
      {
        id: "buy-aapl",
        occurredAt: "2026-01-02",
        accountId,
        type: "BUY",
        symbol: "AAPL",
        quantity: 0.06595181818181818,
        priceUsd: 285.83,
        feeUsd: 0,
      },
    ];
    const markup = renderIn("en", (
      <HoldingActivityPanel
        symbol="AAPL"
        events={noisyLedger}
        quantity={0.06595181818181818}
        averageCostUsd={285.83}
        costUsd={18.85}
        formatUsd={usd}
      />
    ));
    expect(markup).toContain("0.065952 shares · avg $285.83 · cost $18.85");
    expect(markup).toContain("0.065952 @ $285.83");
    expect(markup).not.toContain("0.06595181818181818");
  });
});
