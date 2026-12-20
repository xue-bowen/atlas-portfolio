import { AppError } from "./appError";
import { messageRef } from "../i18n/translate";

import type { MessageKey } from "../i18n/messages";
import type { LedgerEvent } from "./ledger";
import { validateLedgerTimeline } from "./validateLedgerTimeline";
import { isValidStockSplitRatio } from "./stockSplit";
import { translate } from "../i18n/translate";

export interface EditField {
  key: string;
  /** English label, used in validation messages. */
  label: string;
  labelKey: MessageKey;
  kind: "number" | "text" | "select";
  allowZero?: boolean;
  options?: string[];
}

const symbol: EditField = { key: "symbol", label: "Symbol", labelKey: "common.symbol", kind: "text" };
const quantity: EditField = {
  key: "quantity",
  label: "Quantity",
  labelKey: "form.quantity",
  kind: "number",
};
const price: EditField = {
  key: "priceUsd",
  label: "Price (USD per share)",
  labelKey: "form.priceUsd",
  kind: "number",
};
const fee: EditField = {
  key: "feeUsd",
  label: "Fee (USD)",
  labelKey: "form.feeUsd",
  kind: "number",
  allowZero: true,
};
const cny: EditField = {
  key: "amountCny",
  label: "Amount (CNY)",
  labelKey: "editor.amountCny",
  kind: "number",
};
const usd: EditField = {
  key: "amountUsd",
  label: "Amount (USD)",
  labelKey: "editor.amountUsd",
  kind: "number",
};

function optionField(key: string, labelKey: MessageKey, allowZero = false): EditField {
  return { key, label: translate("en", labelKey), labelKey, kind: "number", ...(allowZero ? { allowZero } : {}) };
}

// The contract identity (underlying, expiry, strike, right, multiplier) is not editable.
const optionContracts = optionField("contracts", "options.edit.contracts");
const optionPremium = optionField("premiumUsd", "options.edit.premium");
const optionFee = optionField("feeUsd", "options.edit.fee", true);

export function getLedgerEditFields(event: LedgerEvent): EditField[] {
  switch (event.type) {
    case "OPTION_TRADE":
      return [optionContracts, optionPremium, optionFee];
    case "OPTION_EXPIRATION":
      return [optionContracts];
    case "OPTION_EXERCISE":
    case "OPTION_ASSIGNMENT":
      return [optionContracts, optionFee];
    case "CNY_DEPOSIT":
    case "CNY_WITHDRAWAL":
      return [cny];
    case "USD_DEPOSIT":
    case "USD_WITHDRAWAL":
      return [usd];
    case "FX_TO_USD":
    case "FX_TO_CNY":
      return [cny, usd];
    case "BUY":
    case "SELL":
      return [symbol, quantity, price, fee];
    case "IN_KIND_CONTRIBUTION":
      return [symbol, quantity, price];
    case "STOCK_SPLIT":
      return [symbol,
        { key: "newShares", label: "New shares", labelKey: "split.newShares", kind: "number" },
        { key: "oldShares", label: "Old shares", labelKey: "split.oldShares", kind: "number" },
      ];
    case "DIVIDEND":
      return [
        symbol,
        { key: "grossAmountUsd", label: "Gross amount (USD)", labelKey: "dividend.grossUsd", kind: "number" },
        {
          key: "withholdingTaxUsd",
          label: "Withholding tax (USD)",
          labelKey: "dividend.withholdingUsd",
          kind: "number",
          allowZero: true,
        },
      ];
    case "INTEREST":
      return "amountUsd" in event
        ? [usd]
        : [
            {
              key: "currency",
              label: "Currency",
              labelKey: "form.currency",
              kind: "select",
              options: ["CNY", "HKD", "USD"],
            },
            {
              key: "amount",
              label: "Amount received after tax",
              labelKey: "editor.amountAfterTax",
              kind: "number",
            },
          ];
    case "FEE":
      return [
        usd,
        {
          key: "category",
          label: "Expense category",
          labelKey: "expense.category",
          kind: "select",
          options: ["COMMISSION", "ADR_FEE", "OTHER"],
        },
      ];
  }
}

export function ledgerEditValues(event: LedgerEvent): Record<string, string> {
  return Object.fromEntries(
    Object.entries(event).map(([key, value]) => [
      key,
      value === undefined ? "" : String(value),
    ]),
  );
}

export function buildLedgerEdit(
  original: LedgerEvent,
  values: Record<string, string>,
): LedgerEvent {
  const date = values.occurredAt;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date ?? "") ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date
  ) {
    throw new AppError("errors.edit.invalidDate");
  }
  const updated: Record<string, unknown> = {
    ...original,
    occurredAt: date,
    note: values.note?.trim() || undefined,
  };
  for (const field of getLedgerEditFields(original)) {
    const raw = values[field.key]?.trim() ?? "";
    if (field.kind === "number") {
      const number = Number(raw);
      if (
        !raw ||
        !Number.isFinite(number) ||
        (field.allowZero ? number < 0 : number <= 0)
      ) {
        throw new AppError("errors.edit.invalidField", { field: messageRef(field.labelKey) }, `Enter a valid ${field.label.toLowerCase()}.`);
      }
      updated[field.key] = number;
    } else {
      if (!raw || (field.options && !field.options.includes(raw))) {
        throw new AppError("errors.edit.invalidField", { field: messageRef(field.labelKey) }, `Enter a valid ${field.label.toLowerCase()}.`);
      }
      updated[field.key] = field.key === "symbol" ? raw.toUpperCase() : raw;
    }
  }
  if (
    original.type === "DIVIDEND" &&
    Number(updated.withholdingTaxUsd) > Number(updated.grossAmountUsd)
  ) {
    throw new AppError("dividend.withholdingExceedsGross");
  }
  if (original.type === "STOCK_SPLIT" && !isValidStockSplitRatio(updated.newShares, updated.oldShares)) {
    throw new AppError("errors.split.invalidRatio");
  }
  // Only fields defined for this event type are editable; identity and metadata survive.
  return updated as unknown as LedgerEvent;
}

export function replaceLedgerEvent(
  events: readonly LedgerEvent[],
  replacement: LedgerEvent,
): LedgerEvent[] {
  const matches = events.filter((event) => event.id === replacement.id);
  if (matches.length !== 1)
    throw new AppError("errors.edit.notFound");
  if (
    matches[0].type !== replacement.type ||
    matches[0].accountId !== replacement.accountId
  ) {
    throw new AppError("errors.edit.typeOrAccountChanged");
  }
  const validated = buildLedgerEdit(matches[0], ledgerEditValues(replacement));
  return validateLedgerTimeline(
    events.map((event) => (event.id === replacement.id ? validated : event)),
  );
}
