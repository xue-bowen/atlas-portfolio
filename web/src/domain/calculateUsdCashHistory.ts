import type { LedgerEvent } from "./ledger";
import { sortLedgerEventsChronologically } from "./sortLedgerEvents";
import { translateRef, type MessageRef } from "../i18n/translate";
import { describeOptionEventRef } from "./options/describeOptionEvent";

export interface UsdCashTransaction {
  id: string;
  occurredAt: string;
  eventType: LedgerEvent["type"];
  description: string;
  /** Translatable description (option events); `description` is its English text. */
  descriptionRef?: MessageRef;
  inflowUsd: number;
  outflowUsd: number;
  balanceUsd: number;
}

interface UsdCashMovement {
  amountUsd: number;
  description: string;
  descriptionRef?: MessageRef;
}

function optionMovement(amountUsd: number, ref: MessageRef): UsdCashMovement {
  return { amountUsd, description: translateRef("en", ref), descriptionRef: ref };
}

function getUsdCashMovement(
  event: LedgerEvent,
): UsdCashMovement | undefined {
  switch (event.type) {
    case "FX_TO_USD":
      return {
        amountUsd: event.amountUsd,
        description: "CNY converted to USD",
      };

    case "FX_TO_CNY":
      return {
        amountUsd: -event.amountUsd,
        description: "USD converted to CNY",
      };

    case "BUY":
      return {
        amountUsd: -(event.quantity * event.priceUsd + event.feeUsd),
        description: `Buy ${event.quantity} ${event.symbol}`,
      };

    case "SELL":
      return {
        amountUsd: event.quantity * event.priceUsd - event.feeUsd,
        description: `Sell ${event.quantity} ${event.symbol}`,
      };

    case "DIVIDEND":
      return {
        amountUsd: event.grossAmountUsd - event.withholdingTaxUsd,
        description: `${event.symbol} dividend received after tax`,
      };

    case "INTEREST":
      if ("amountUsd" in event) {
        return {
          amountUsd: event.amountUsd,
          description: "USD interest received after tax",
        };
      }

      return event.currency === "USD"
        ? {
            amountUsd: event.amount,
            description: "USD interest received after tax",
          }
        : undefined;

    case "FEE":
      return {
        amountUsd: -event.amountUsd,
        description:
          event.category === "ADR_FEE"
            ? "ADR custody fee"
            : event.category === "COMMISSION"
              ? "Commission"
              : "Other USD expense",
      };

    case "OPTION_TRADE": {
      const amount = event.contracts * event.multiplier * event.premiumUsd;
      const buys = event.action === "BUY_TO_OPEN" || event.action === "BUY_TO_CLOSE";
      return optionMovement(
        buys ? -(amount + event.feeUsd) : amount - event.feeUsd,
        describeOptionEventRef(event),
      );
    }

    case "OPTION_EXERCISE":
    case "OPTION_ASSIGNMENT": {
      const notional = event.contracts * event.multiplier * event.strike;
      const buysShares = (event.type === "OPTION_EXERCISE") === (event.right === "CALL");
      return optionMovement(
        buysShares ? -(notional + event.feeUsd) : notional - event.feeUsd,
        describeOptionEventRef(event),
      );
    }

    case "CNY_DEPOSIT":
    case "CNY_WITHDRAWAL":
    case "IN_KIND_CONTRIBUTION":
    case "STOCK_SPLIT":
    case "OPTION_EXPIRATION":
      return undefined;
  }
}

export function calculateUsdCashHistory(
  events: LedgerEvent[],
): UsdCashTransaction[] {
  let balanceUsd = 0;

  return sortLedgerEventsChronologically(events)
    .flatMap((event) => {
      const movement = getUsdCashMovement(event);

      if (!movement) {
        return [];
      }

      balanceUsd += movement.amountUsd;

      return [
        {
          id: event.id,
          occurredAt: event.occurredAt,
          eventType: event.type,
          description: movement.description,
          ...(movement.descriptionRef ? { descriptionRef: movement.descriptionRef } : {}),
          inflowUsd: Math.max(movement.amountUsd, 0),
          outflowUsd: Math.max(-movement.amountUsd, 0),
          balanceUsd,
        },
      ];
    });
}
