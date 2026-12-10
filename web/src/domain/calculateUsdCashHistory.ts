import { messageRef, type MessageRef } from "../i18n/translate";
import type { LedgerEvent } from "./ledger";
import { sortLedgerEventsChronologically } from "./sortLedgerEvents";

export interface UsdCashTransaction {
  id: string;
  occurredAt: string;
  eventType: LedgerEvent["type"];
  description: MessageRef;
  inflowUsd: number;
  outflowUsd: number;
  balanceUsd: number;
}

interface UsdCashMovement {
  amountUsd: number;
  description: MessageRef;
}

function getUsdCashMovement(
  event: LedgerEvent,
): UsdCashMovement | undefined {
  switch (event.type) {
    case "FX_TO_USD":
      return {
        amountUsd: event.amountUsd,
        description: messageRef("cashHistory.cnyToUsd"),
      };

    case "FX_TO_CNY":
      return {
        amountUsd: -event.amountUsd,
        description: messageRef("cashHistory.usdToCny"),
      };

    case "BUY":
      return {
        amountUsd: -(event.quantity * event.priceUsd + event.feeUsd),
        description: messageRef("cashHistory.buy", { quantity: event.quantity, symbol: event.symbol }),
      };

    case "SELL":
      return {
        amountUsd: event.quantity * event.priceUsd - event.feeUsd,
        description: messageRef("cashHistory.sell", { quantity: event.quantity, symbol: event.symbol }),
      };

    case "DIVIDEND":
      return {
        amountUsd: event.grossAmountUsd - event.withholdingTaxUsd,
        description: messageRef("cashHistory.dividend", { symbol: event.symbol }),
      };

    case "INTEREST":
      if ("amountUsd" in event) {
        return {
          amountUsd: event.amountUsd,
          description: messageRef("cashHistory.usdInterest"),
        };
      }

      return event.currency === "USD"
        ? {
            amountUsd: event.amount,
            description: messageRef("cashHistory.usdInterest"),
          }
        : undefined;

    case "FEE":
      return {
        amountUsd: -event.amountUsd,
        description: messageRef(`feeCategory.${event.category}`),
      };

    case "CNY_DEPOSIT":
    case "CNY_WITHDRAWAL":
    case "IN_KIND_CONTRIBUTION":
    case "STOCK_SPLIT":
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
          inflowUsd: Math.max(movement.amountUsd, 0),
          outflowUsd: Math.max(-movement.amountUsd, 0),
          balanceUsd,
        },
      ];
    });
}
