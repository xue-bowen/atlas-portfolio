import type { LedgerEvent } from "../domain/ledger";
import { describeOptionEventRef } from "../domain/options/describeOptionEvent";
import { formatShareQuantity, formattersFor } from "../i18n/format";
import { messageRef, type MessageRef } from "../i18n/translate";

/** Decorative row icon. The visible label still comes from the dictionary. */
export type LedgerIconName =
  | "deposit"
  | "withdraw"
  | "exchange"
  | "buy"
  | "sell"
  | "split"
  | "cashback"
  | "dividend"
  | "interest"
  | "fee"
  | "option";

export type LedgerAmountTone = "in" | "out" | "neutral";

export interface LedgerRowAmount {
  /** A figure already present in `describeEvent` for this event, same symbols and decimals. */
  text: string;
  tone: LedgerAmountTone;
}

// Currency formatting is the same in every UI language (fixed $ / ¥ / HK$).
const { money } = formattersFor("en");
const cny = (amount: number) => `¥${amount.toFixed(2)}`;
const usd = (amount: number) => `$${amount.toFixed(2)}`;

/** One-line, language-neutral summary of a ledger event for lists and the detail heading. */
export function describeEvent(event: LedgerEvent): MessageRef {
  switch (event.type) {
    case "CNY_DEPOSIT":
      return messageRef("event.deposit", { amount: cny(event.amountCny) });
    case "CNY_WITHDRAWAL":
      return messageRef("event.withdrawal", { amount: cny(event.amountCny) });
    case "USD_DEPOSIT":
      return messageRef("event.deposit", { amount: usd(event.amountUsd) });
    case "USD_WITHDRAWAL":
      return messageRef("event.withdrawal", { amount: usd(event.amountUsd) });
    case "FX_TO_USD":
      return messageRef("event.exchange", { from: cny(event.amountCny), to: usd(event.amountUsd) });
    case "FX_TO_CNY":
      return messageRef("event.exchange", { from: usd(event.amountUsd), to: cny(event.amountCny) });
    case "BUY":
    case "SELL":
      return messageRef(event.type === "BUY" ? "event.buy" : "event.sell", {
        quantity: formatShareQuantity(event.quantity),
        symbol: event.symbol,
        price: usd(event.priceUsd),
      });
    case "STOCK_SPLIT":
      return messageRef("event.split", {
        symbol: event.symbol,
        newShares: event.newShares,
        oldShares: event.oldShares,
      });
    case "IN_KIND_CONTRIBUTION":
      return messageRef("event.cashback", {
        quantity: formatShareQuantity(event.quantity),
        symbol: event.symbol,
        price: usd(event.priceUsd),
      });
    case "DIVIDEND":
      return messageRef("event.dividend", { symbol: event.symbol, amount: usd(event.grossAmountUsd) });
    case "INTEREST":
      return messageRef("event.interest", {
        amount: "amountUsd" in event ? money(event.amountUsd, "USD") : money(event.amount, event.currency),
      });
    case "OPTION_TRADE":
    case "OPTION_EXPIRATION":
    case "OPTION_EXERCISE":
    case "OPTION_ASSIGNMENT":
      return describeOptionEventRef(event);
    case "FEE":
      return messageRef("event.fee", {
        category: messageRef(`feeCategory.${event.category}`),
        amount: money(event.amountUsd, "USD"),
      });
  }
}

export function ledgerIconForType(type: LedgerEvent["type"]): LedgerIconName {
  switch (type) {
    case "CNY_DEPOSIT":
    case "USD_DEPOSIT":
      return "deposit";
    case "CNY_WITHDRAWAL":
    case "USD_WITHDRAWAL":
      return "withdraw";
    case "FX_TO_USD":
    case "FX_TO_CNY":
      return "exchange";
    case "BUY":
      return "buy";
    case "SELL":
      return "sell";
    case "STOCK_SPLIT":
      return "split";
    case "IN_KIND_CONTRIBUTION":
      return "cashback";
    case "DIVIDEND":
      return "dividend";
    case "INTEREST":
      return "interest";
    case "FEE":
      return "fee";
    case "OPTION_TRADE":
    case "OPTION_EXPIRATION":
    case "OPTION_EXERCISE":
    case "OPTION_ASSIGNMENT":
      return "option";
  }
}

/**
 * Right-hand figure for a ledger row. Uses the same ungrouped symbols as
 * `describeEvent` (or `money()` where that description already does) so the
 * row does not introduce a differently rounded number.
 */
export function ledgerRowAmount(event: LedgerEvent): LedgerRowAmount | null {
  switch (event.type) {
    case "CNY_DEPOSIT":
      return { text: `+${cny(event.amountCny)}`, tone: "in" };
    case "CNY_WITHDRAWAL":
      return { text: `−${cny(event.amountCny)}`, tone: "out" };
    case "USD_DEPOSIT":
      return { text: `+${usd(event.amountUsd)}`, tone: "in" };
    case "USD_WITHDRAWAL":
      return { text: `−${usd(event.amountUsd)}`, tone: "out" };
    case "FX_TO_USD":
      return { text: `+${usd(event.amountUsd)}`, tone: "in" };
    case "FX_TO_CNY":
      return { text: `+${cny(event.amountCny)}`, tone: "in" };
    case "BUY":
    case "SELL":
      return { text: usd(event.priceUsd), tone: "neutral" };
    case "STOCK_SPLIT":
      return { text: `${event.newShares}:${event.oldShares}`, tone: "neutral" };
    case "IN_KIND_CONTRIBUTION":
      return { text: usd(event.priceUsd), tone: "neutral" };
    case "DIVIDEND":
      return { text: `+${usd(event.grossAmountUsd)}`, tone: "in" };
    case "INTEREST":
      return {
        text: `+${"amountUsd" in event ? money(event.amountUsd, "USD") : money(event.amount, event.currency)}`,
        tone: "in",
      };
    case "FEE":
      return { text: `−${money(event.amountUsd, "USD")}`, tone: "out" };
    case "OPTION_TRADE":
      return { text: money(event.premiumUsd, "USD"), tone: "neutral" };
    case "OPTION_EXPIRATION":
      return null;
    case "OPTION_EXERCISE":
    case "OPTION_ASSIGNMENT":
      return { text: money(event.strike, "USD"), tone: "neutral" };
  }
}
