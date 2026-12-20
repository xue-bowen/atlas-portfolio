import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../domain/ledger";
import { createI18n, I18nContext } from "../i18n/i18nContext";
import type { Locale } from "../i18n/locales";
import { StockSplitForm } from "./StockSplitForm";
import { TransactionEditor } from "./TransactionEditor";

const renderIn = (locale: Locale, element: ReactElement) =>
  renderToStaticMarkup(<I18nContext.Provider value={createI18n(locale)}>{element}</I18nContext.Provider>);

const ledger: LedgerEvent[] = [
  { id: "d", accountId: "anonymous", occurredAt: "2026-01-01", type: "CNY_DEPOSIT", amountCny: 10_000 },
  { id: "fx", accountId: "anonymous", occurredAt: "2026-01-02", type: "FX_TO_USD", amountCny: 7_000, amountUsd: 1_000 },
  { id: "fee", accountId: "anonymous", occurredAt: "2026-01-03", type: "FEE", category: "ADR_FEE", amountUsd: 1 },
];
const noop = async () => true;

describe("forms in Chinese", () => {
  it("labels the stock split form", () => {
    const markup = renderIn("zh-Hans", <StockSplitForm ledger={ledger} initialDate="2026-01-04" onSave={noop} />);
    expect(markup).toContain("拆股 / 并股");
    expect(markup).toContain("生效日期");
    expect(markup).toContain('placeholder="例如 NVDA"');
    expect(markup).toContain("确认并保存拆并股");
    expect(markup).not.toMatch(/>[^<]*\b(Effective|Split|shares)\b/);
  });

  it("labels the transaction editor and keeps option values as codes", () => {
    const markup = renderIn("zh-Hans", (
      <TransactionEditor event={ledger[2]} ledger={ledger} onSave={noop} onCancel={() => undefined} />
    ));
    expect(markup).toContain("编辑交易");
    expect(markup).toContain('value="费用"');
    expect(markup).toContain("费用类别");
    expect(markup).toContain('<option value="ADR_FEE" selected="">ADR 托管费</option>');
    expect(markup).toContain("保存更改");
  });

  it("shows cleaned fractional share counts in the transaction editor preview", () => {
    const fractional: LedgerEvent[] = [
      ...ledger,
      { id: "fx2", accountId: "anonymous", occurredAt: "2026-01-03", type: "FX_TO_USD", amountCny: 700, amountUsd: 100 },
      { id: "buy", accountId: "anonymous", occurredAt: "2026-01-04", type: "BUY", symbol: "ABNB", quantity: 0.006100000000000001, priceUsd: 173.23, feeUsd: 0 },
    ];
    const markup = renderIn("zh-Hans", (
      <TransactionEditor event={fractional[4]} ledger={fractional} onSave={noop} onCancel={() => undefined} />
    ));
    expect(markup).toContain("0.0061 → 0.0061");
    expect(markup).toContain('value="0.006100000000000001"');
  });

  it("edits a USD deposit amount in dollars", () => {
    const usdDeposit: LedgerEvent = {
      id: "usd-in",
      accountId: "anonymous",
      occurredAt: "2026-01-04",
      type: "USD_DEPOSIT",
      amountUsd: 250,
    };
    const markup = renderIn("en", (
      <TransactionEditor event={usdDeposit} ledger={[usdDeposit]} onSave={noop} onCancel={() => undefined} />
    ));
    expect(markup).toContain("USD deposit");
    expect(markup).toContain("Amount (USD)");
    expect(markup).toContain('value="250"');
    expect(markup).toContain("$250.00 → $250.00");
  });

  it("labels a USD withdrawal editor in Chinese", () => {
    const funded: LedgerEvent[] = [
      { id: "usd-in", accountId: "anonymous", occurredAt: "2026-01-04", type: "USD_DEPOSIT", amountUsd: 250 },
      { id: "usd-out", accountId: "anonymous", occurredAt: "2026-01-05", type: "USD_WITHDRAWAL", amountUsd: 40 },
    ];
    const markup = renderIn("zh-Hans", (
      <TransactionEditor event={funded[1]} ledger={funded} onSave={noop} onCancel={() => undefined} />
    ));
    expect(markup).toContain('value="美元出金"');
    expect(markup).toContain("金额（美元）");
  });

  it("keeps the English editor wording", () => {
    const markup = renderIn("en", (
      <TransactionEditor event={ledger[2]} ledger={ledger} onSave={noop} onCancel={() => undefined} />
    ));
    expect(markup).toContain("Expense category");
    expect(markup).toContain('<option value="COMMISSION">Commission</option>');
    expect(markup).toContain("Save changes");
  });
});
