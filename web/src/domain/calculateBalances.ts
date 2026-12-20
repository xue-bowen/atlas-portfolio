import { AppError } from "./appError";
import { formatShareQuantity } from "../i18n/format";
import { messageRef } from "../i18n/translate";

import type { LedgerEvent } from "./ledger";
import { sortLedgerEventsChronologically } from "./sortLedgerEvents";
import { isValidStockSplitRatio } from "./stockSplit";
import { isCalendarDate } from "./marketData";
import {
  applyOptionEvent,
  sortOptionPositions,
  type OptionPositionBalance,
} from "./options/optionAccounting";
import { OptionLedgerError } from "./options/optionErrors";
import { isOptionEvent } from "./ledger";

export type { OptionPositionBalance } from "./options/optionAccounting";

export interface PositionBalance {
  symbol: string;
  quantity: number;
  costUsd: number;
}

export interface PortfolioBalances {
  cnyCash: number;
  hkdCash: number;
  usdCash: number;
  positions: PositionBalance[];
  /** All realized P/L, stocks and options. */
  realizedPnlUsd: number;
  totalFeesUsd: number;
  /** Open option contracts, sorted by expiry. Stock `positions` never contain options. */
  optionPositions: OptionPositionBalance[];
  /** Realized P/L from option closing trades and expirations (included in realizedPnlUsd). */
  realizedOptionPnlUsd: number;
}

export interface BalanceCalculationOptions {
  validateTimeline?: boolean;
}

export function calculateBalances(
  events: readonly LedgerEvent[],
  options: BalanceCalculationOptions = {},
): PortfolioBalances {
  let cnyCash = 0;
  let hkdCash = 0;
  let usdCash = 0;
  let realizedPnlUsd = 0;
  let totalFeesUsd = 0;
  let realizedOptionPnlUsd = 0;

  const optionPositions = new Map<string, OptionPositionBalance>();
  const positions = new Map<string, PositionBalance>();
  const tradedDates = new Set<string>();
  const splitDates = new Set<string>();

  const orderedEvents = sortLedgerEventsChronologically(events);

  for (const event of orderedEvents) {
    if (event.type === "BUY" || event.type === "SELL" || event.type === "IN_KIND_CONTRIBUTION") {
      tradedDates.add(`${event.occurredAt}:${event.symbol}`);
    }
    if (isOptionEvent(event)) {
      const effect = applyOptionEvent(optionPositions, event);
      usdCash += effect.cashUsd;
      realizedOptionPnlUsd += effect.realizedOptionPnlUsd;
      realizedPnlUsd += effect.realizedOptionPnlUsd;
      totalFeesUsd += effect.feeUsd;
      const leg = effect.stockLeg;
      if (leg) {
        tradedDates.add(`${event.occurredAt}:${leg.symbol}`);
        const position = positions.get(leg.symbol) ?? { symbol: leg.symbol, quantity: 0, costUsd: 0 };
        if (leg.kind === "ADD") {
          position.quantity += leg.shares;
          position.costUsd += leg.costUsd;
          positions.set(leg.symbol, position);
        } else {
          if (position.quantity < leg.shares - 1e-9) {
            throw new OptionLedgerError("options.errors.insufficientShares", {
              symbol: leg.symbol,
              date: event.occurredAt,
              shares: formatShareQuantity(leg.shares),
              held: formatShareQuantity(position.quantity),
            });
          }
          const soldCostUsd = reducePosition(positions, position, leg.shares);
          realizedPnlUsd += leg.proceedsForPnlUsd - soldCostUsd;
        }
      }
    }
    switch (event.type) {
      case "CNY_DEPOSIT":
        cnyCash += event.amountCny;
        break;

      case "CNY_WITHDRAWAL":
        cnyCash -= event.amountCny;
        break;

      case "USD_DEPOSIT":
        usdCash += event.amountUsd;
        break;

      case "USD_WITHDRAWAL":
        usdCash -= event.amountUsd;
        break;

      case "FX_TO_USD":
        cnyCash -= event.amountCny;
        usdCash += event.amountUsd;
        break;

      case "FX_TO_CNY":
        usdCash -= event.amountUsd;
        cnyCash += event.amountCny;
        break;

      case "BUY": {
        const tradeCost = event.quantity * event.priceUsd + event.feeUsd;
        usdCash -= tradeCost;
        totalFeesUsd += event.feeUsd;

        const position = positions.get(event.symbol) ?? {
          symbol: event.symbol,
          quantity: 0,
          costUsd: 0,
        };

        position.quantity += event.quantity;
        position.costUsd += tradeCost;
        positions.set(event.symbol, position);
        break;
      }

      case "IN_KIND_CONTRIBUTION": {
        const contributionValueUsd = event.quantity * event.priceUsd;
        const position = positions.get(event.symbol) ?? {
          symbol: event.symbol,
          quantity: 0,
          costUsd: 0,
        };

        position.quantity += event.quantity;
        position.costUsd += contributionValueUsd;
        positions.set(event.symbol, position);
        break;
      }

      case "STOCK_SPLIT": {
        if (!isCalendarDate(event.occurredAt)) throw new AppError("errors.split.invalidDate");
        if (!isValidStockSplitRatio(event.newShares, event.oldShares)) {
          throw new AppError("errors.split.invalidRatio");
        }
        const key = `${event.occurredAt}:${event.symbol}`;
        if (tradedDates.has(key)) throw new AppError("errors.split.afterTrades");
        if (splitDates.has(key)) throw new AppError("errors.split.duplicate");
        splitDates.add(key);
        const position = positions.get(event.symbol);
        if ([...optionPositions.values()].some((option) => option.contract.underlying === event.symbol.trim().toUpperCase())) {
          throw new OptionLedgerError("options.errors.splitWithOpenOptions", {
            symbol: event.symbol,
            date: event.occurredAt,
          });
        }
        if (!position || position.quantity <= 0) {
          throw new AppError("errors.split.noPosition", { symbol: event.symbol, date: event.occurredAt });
        }
        const quantity = position.quantity * (event.newShares / event.oldShares);
        if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(position.costUsd / quantity)) {
          throw new AppError("errors.split.unsupportedResult");
        }
        position.quantity = quantity;
        break;
      }

      case "SELL": {
        const position = positions.get(event.symbol);

        if (!position || position.quantity < event.quantity) {
          throw new AppError("errors.ledger.insufficientPosition", { quantity: formatShareQuantity(event.quantity), symbol: event.symbol });
        }

        const soldCostUsd = reducePosition(positions, position, event.quantity);
        const saleProceedsUsd = event.quantity * event.priceUsd - event.feeUsd;

        usdCash += saleProceedsUsd;
        realizedPnlUsd += saleProceedsUsd - soldCostUsd;
        totalFeesUsd += event.feeUsd;
        break;
      }

      case "DIVIDEND":
        usdCash += event.grossAmountUsd - event.withholdingTaxUsd;
        break;

      case "INTEREST":
        if ("amountUsd" in event) {
          usdCash += event.amountUsd;
        } else if (event.currency === "CNY") {
          cnyCash += event.amount;
        } else if (event.currency === "HKD") {
          hkdCash += event.amount;
        } else {
          usdCash += event.amount;
        }
        break;

      case "FEE":
        usdCash -= event.amountUsd;
        totalFeesUsd += event.amountUsd;
        break;
    }

    if (options.validateTimeline) {
      const cashBalances = [
        ["CNY", cnyCash],
        ["HKD", hkdCash],
        ["USD", usdCash],
      ] as const;
      const insufficientCash = cashBalances.find(
        ([, balance]) => balance < -1e-8,
      );

      if (insufficientCash) {
        throw new AppError(
          "errors.ledger.insufficientCash",
          { currency: insufficientCash[0], eventType: messageRef(`eventType.${event.type}`), date: event.occurredAt },
          `Insufficient cash in ${insufficientCash[0]} after ${event.type} on ${event.occurredAt}.`,
        );
      }

      const affectedPosition =
        "symbol" in event
          ? positions.get(event.symbol)
          : "underlying" in event
            ? positions.get(event.underlying)
            : undefined;
      const calculatedValues = [
        cnyCash,
        hkdCash,
        usdCash,
        realizedPnlUsd,
        totalFeesUsd,
        ...(affectedPosition
          ? [affectedPosition.quantity, affectedPosition.costUsd]
          : []),
        ...[...optionPositions.values()].map((option) => option.openAmountUsd),
      ];

      if (!calculatedValues.every(Number.isFinite)) {
        throw new AppError(
          "errors.ledger.amountsTooLarge",
          { eventType: messageRef(`eventType.${event.type}`), date: event.occurredAt },
          `Transaction amounts are too large after ${event.type} on ${event.occurredAt}.`,
        );
      }
    }
  }

  return {
    cnyCash,
    hkdCash,
    usdCash,
    positions: [...positions.values()].sort((a, b) =>
      a.symbol.localeCompare(b.symbol),
    ),
    realizedPnlUsd,
    totalFeesUsd,
    optionPositions: sortOptionPositions(optionPositions.values()),
    realizedOptionPnlUsd,
  };
}

/** Average-cost reduction shared by sales and option-driven share deliveries; returns the cost removed. */
function reducePosition(
  positions: Map<string, PositionBalance>,
  position: PositionBalance,
  quantity: number,
): number {
  const soldCostUsd = (position.costUsd / position.quantity) * quantity;
  position.quantity -= quantity;
  position.costUsd -= soldCostUsd;
  if (position.quantity === 0) {
    positions.delete(position.symbol);
  } else {
    positions.set(position.symbol, position);
  }
  return soldCostUsd;
}
