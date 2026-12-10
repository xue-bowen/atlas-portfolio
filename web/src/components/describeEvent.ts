import type { LedgerEvent } from "../domain/ledger";
import { describeOptionEventRef } from "../domain/options/describeOptionEvent";
import { formattersFor } from "../i18n/format";
import { messageRef, type MessageRef } from "../i18n/translate";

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
    case "FX_TO_USD":
      return messageRef("event.exchange", { from: cny(event.amountCny), to: usd(event.amountUsd) });
    case "FX_TO_CNY":
      return messageRef("event.exchange", { from: usd(event.amountUsd), to: cny(event.amountCny) });
    case "BUY":
    case "SELL":
      return messageRef(event.type === "BUY" ? "event.buy" : "event.sell", {
        quantity: event.quantity,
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
        quantity: event.quantity,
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
