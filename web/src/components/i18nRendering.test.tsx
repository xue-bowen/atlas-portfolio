import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { calculateBalances } from "../domain/calculateBalances";
import { calculateUsdCashHistory } from "../domain/calculateUsdCashHistory";
import type { LedgerEvent } from "../domain/ledger";
import { formatShareQuantity } from "../i18n/format";
import { createI18n, I18nContext } from "../i18n/i18nContext";
import type { Locale } from "../i18n/locales";
import { translate, translateRef } from "../i18n/translate";
import { CnyNavChart } from "./CnyNavChart";
import { describeEvent } from "./describeEvent";
import { HistoryIssueList } from "./HistoryIssueList";
import { LedgerEventList } from "./LedgerEventList";
import { UsdCashHistoryTable } from "./UsdCashHistoryTable";
import { UsdTwrChart } from "./UsdTwrChart";

const renderIn = (locale: Locale, element: ReactElement) =>
  renderToStaticMarkup(<I18nContext.Provider value={createI18n(locale)}>{element}</I18nContext.Provider>);

const base = { accountId: "anonymous" } as const;
const events: LedgerEvent[] = [
  { ...base, id: "d", occurredAt: "2026-01-01", type: "CNY_DEPOSIT", amountCny: 10_000 },
  { ...base, id: "w", occurredAt: "2026-01-02", type: "CNY_WITHDRAWAL", amountCny: 100 },
  { ...base, id: "fx", occurredAt: "2026-01-03", type: "FX_TO_USD", amountCny: 7_000, amountUsd: 1_000 },
  { ...base, id: "b", occurredAt: "2026-01-04", type: "BUY", symbol: "VOO", quantity: 2, priceUsd: 400, feeUsd: 1 },
  { ...base, id: "s", occurredAt: "2026-01-05", type: "SELL", symbol: "VOO", quantity: 1, priceUsd: 410, feeUsd: 1 },
  { ...base, id: "split", occurredAt: "2026-01-06", type: "STOCK_SPLIT", symbol: "VOO", newShares: 4, oldShares: 1 },
  { ...base, id: "div", occurredAt: "2026-01-07", type: "DIVIDEND", symbol: "VOO", grossAmountUsd: 10, withholdingTaxUsd: 1 },
  { ...base, id: "int", occurredAt: "2026-01-08", type: "INTEREST", currency: "HKD", amount: 12.5 },
  { ...base, id: "fee", occurredAt: "2026-01-09", type: "FEE", category: "ADR_FEE", amountUsd: 0.5 },
  { ...base, id: "usd-in", occurredAt: "2026-01-10", type: "USD_DEPOSIT", amountUsd: 200 },
  { ...base, id: "usd-out", occurredAt: "2026-01-11", type: "USD_WITHDRAWAL", amountUsd: 40 },
];

describe("describeEvent", () => {
  it("keeps the English wording and fixed currency symbols", () => {
    expect(events.map((event) => translateRef("en", describeEvent(event)))).toEqual([
      "Deposit ¥10000.00",
      "Withdraw ¥100.00",
      "Exchange ¥7000.00 → $1000.00",
      "Buy 2 VOO @ $400.00",
      "Sell 1 VOO @ $410.00",
      "Split VOO: 4 new for 1 old shares",
      "VOO dividend: $10.00 gross",
      "Interest received after tax: HK$12.50",
      "ADR custody fee: $0.50",
      "Deposit $200.00",
      "Withdraw $40.00",
    ]);
  });

  it("describes every event in Chinese without English words", () => {
    for (const event of events) {
      const text = translateRef("zh-Hans", describeEvent(event));
      expect(text, event.id).toMatch(/\p{Script=Han}/u);
      expect(text.replace(/VOO|ADR|HK\$/g, ""), event.id).not.toMatch(/[A-Za-z]{2,}/);
    }
    expect(translateRef("zh-Hans", describeEvent(events[8]))).toBe("ADR 托管费：$0.50");
    expect(translateRef("zh-Hans", describeEvent(events[9]))).toBe("入金 $200.00");
    expect(translateRef("zh-Hans", describeEvent(events[10]))).toBe("出金 $40.00");
  });

  it("hides floating-point noise in buy, sell, and cashback share counts", () => {
    const noisy: LedgerEvent[] = [
      { ...base, id: "abnb", occurredAt: "2026-01-04", type: "BUY", symbol: "ABNB", quantity: 0.006100000000000001, priceUsd: 173.23, feeUsd: 0 },
      { ...base, id: "amzn", occurredAt: "2026-01-05", type: "SELL", symbol: "AMZN", quantity: 0.059699999999999996, priceUsd: 265.25, feeUsd: 0 },
      { ...base, id: "aapl", occurredAt: "2026-01-06", type: "IN_KIND_CONTRIBUTION", symbol: "AAPL", quantity: 0.06595181818181818, priceUsd: 285.83, source: "CASHBACK_REWARD", currency: "USD" },
    ];
    expect(noisy.map((event) => translateRef("en", describeEvent(event)))).toEqual([
      "Buy 0.0061 ABNB @ $173.23",
      "Sell 0.0597 AMZN @ $265.25",
      "Payment cashback: 0.065952 AAPL @ $285.83",
    ]);
    expect(translateRef("zh-Hans", describeEvent(noisy[0]))).toBe("买入 0.0061 股 ABNB @ $173.23");
    expect(translate("zh-Hans", "positions.rowDetail", {
      quantity: formatShareQuantity(0.006100000000000001),
      cost: "$173.23",
    })).toBe("0.0061 股 · 均价 $173.23");
    expect(translate("en", "positions.rowDetail", {
      quantity: formatShareQuantity(0.06595181818181818),
      cost: "$285.83",
    })).toBe("0.065952 · avg $285.83");
  });
});

describe("lists in Chinese", () => {
  const many: LedgerEvent[] = Array.from({ length: 25 }, (_, index) => ({
    ...base,
    id: `fx-${index}`,
    occurredAt: `2026-02-${String(index + 1).padStart(2, "0")}`,
    type: "FX_TO_USD" as const,
    amountCny: 70,
    amountUsd: 10,
  }));

  it("translates the USD cash table, paging and month filter", () => {
    const markup = renderIn("zh-Hans", (
      <UsdCashHistoryTable transactions={calculateUsdCashHistory([...events.slice(0, 1), ...many])} formatUsd={(value) => `$${value}`} />
    ));
    expect(markup).toContain("显示 20 / 25 条美元现金变动");
    expect(markup).toContain("再显示 5 条");
    expect(markup).toContain(">余额<");
    expect(markup).toContain(">人民币兑美元<");
    expect(markup).toContain(">人民币兑换为美元<");
    expect(markup).not.toContain("FX_TO_USD");
  });

  it("lists USD deposits and withdrawals in the USD cash history", () => {
    const history = calculateUsdCashHistory([
      { ...base, id: "usd-in", occurredAt: "2026-01-10", type: "USD_DEPOSIT", amountUsd: 200 },
      { ...base, id: "usd-out", occurredAt: "2026-01-11", type: "USD_WITHDRAWAL", amountUsd: 40 },
    ]);
    expect(history.map((row) => [row.inflowUsd, row.outflowUsd, row.balanceUsd])).toEqual([
      [200, 0, 200],
      [0, 40, 160],
    ]);
    const markup = renderIn("en", (
      <UsdCashHistoryTable transactions={history} formatUsd={(value) => `$${value.toFixed(2)}`} />
    ));
    expect(markup).toContain("USD deposit");
    expect(markup).toContain("USD withdrawal");
    expect(markup).toContain("$160.00");
  });

  it("translates the ledger list footer", () => {
    const markup = renderIn("zh-Hans", (
      <LedgerEventList
        events={[...events.slice(0, 1), ...many]}
        describe={(event) => translateRef("zh-Hans", describeEvent(event))}
        selectable={false}
        selectedEventId={null}
        onSelect={() => undefined}
      />
    ));
    expect(markup).toContain("显示 20 / 26 条交易");
    expect(markup).toContain("全部月份");
    expect(markup).toContain("换汇 ¥70.00 → $10.00");
    expect(markup).toContain("搜索交易");
    expect(markup).toContain("股票交易");
    expect(markup).toContain("期权交易");
    expect(markup).toContain("外汇交易");
  });

  it("shows cleaned share counts in the USD cash history", () => {
    const history = calculateUsdCashHistory([
      ...events.slice(0, 3),
      { ...base, id: "brk", occurredAt: "2026-01-04", type: "BUY", symbol: "BRK.B", quantity: 0.009600000000000001, priceUsd: 526.96, feeUsd: 0 },
    ]);
    const markup = renderIn("zh-Hans", (
      <UsdCashHistoryTable transactions={history} formatUsd={(value) => `$${value.toFixed(2)}`} />
    ));
    expect(markup).toContain("买入 0.0096 股 BRK.B");
    expect(markup).not.toContain("0.009600000000000001");
    expect(calculateBalances([
      { ...base, id: "brk", occurredAt: "2026-01-04", type: "BUY", symbol: "BRK.B", quantity: 0.009600000000000001, priceUsd: 526.96, feeUsd: 0 },
    ]).positions[0].quantity).toBe(0.009600000000000001);
  });
});

describe("charts and issues in Chinese", () => {
  it("labels the NAV chart and uses 万 compact units", () => {
    const point = (date: string, navCny: number) => ({
      date, navCny, externalCashContributionsCny: 0, externalWithdrawalsCny: 0, externalInKindContributionsCny: 0,
      netExternalFlowCny: 0, cumulativeExternalCashContributionsCny: 10_000, cumulativeExternalWithdrawalsCny: 0,
      cumulativeExternalInKindContributionsCny: 0, cumulativeNetContributionsCny: 10_000, totalPnlCny: navCny - 10_000,
    });
    const points = [point("2026-01-02", 10_000), point("2026-02-06", 25_000), point("2026-03-06", 20_000)];
    const zh = renderIn("zh-Hans", <CnyNavChart points={points} />);
    expect(zh).toContain("组合价值");
    expect(zh).toContain("最高 ¥2.5万");
    expect(zh).toContain("期末价值 ¥20,000.00");
    const en = renderIn("en", <CnyNavChart points={points} />);
    expect(en).toMatch(/max ¥25(?:\.0)?K/);
  });

  it("labels the TWR chart legend", () => {
    const twr = (date: string, growthIndex: number) => ({
      date, growthIndex, navUsd: growthIndex, netExternalFlowUsd: 0, periodReturn: 0, cumulativeReturn: growthIndex / 100 - 1,
    });
    const markup = renderIn("zh-Hans", (
      <UsdTwrChart
        points={[twr("2026-01-02", 100), twr("2026-01-09", 104)]}
        benchmarks={[{ symbol: "IVV", series: [{ date: "2026-01-02", adjustedCloseUsd: 500 }, { date: "2026-01-09", adjustedCloseUsd: 510 }] }]}
      />
    ));
    expect(markup).toContain("组合（美元 TWR）");
    expect(markup).toContain("IVV（调整后）");
  });

  it("translates issue groups", () => {
    const markup = renderIn("zh-Hans", (
      <HistoryIssueList
        limit={1}
        groups={[
          { kind: "SECURITY_PROFILE", symbol: "QQQ", dateCount: 3, firstDate: "2026-01-02", lastDate: "2026-01-16", message: "" },
          { kind: "USD_CNY", dateCount: 1, firstDate: "2026-01-09", lastDate: "2026-01-09", message: "" },
        ]}
      />
    ));
    expect(markup).toContain("缺少证券资料 · QQQ");
    expect(markup).toContain("3 个收盘日，2026-01-02 至 2026-01-16");
    expect(markup).toContain("打开证券资料");
    expect(markup).toContain("另有 1 类问题。");
  });
});
