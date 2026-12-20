import type { LedgerEvent, OptionAssignment, OptionExercise } from "./ledger";

export type HoldingActivityFilter = "ALL" | "PURCHASES";

export type ShareChangingEvent = Extract<
  LedgerEvent,
  { type: "BUY" | "SELL" | "STOCK_SPLIT" | "IN_KIND_CONTRIBUTION" | "OPTION_EXERCISE" | "OPTION_ASSIGNMENT" }
>;

export function normalizeHoldingSymbol(symbol: string): string {
  return symbol.trim().toUpperCase();
}

function eventSymbol(event: ShareChangingEvent): string {
  return event.type === "OPTION_EXERCISE" || event.type === "OPTION_ASSIGNMENT"
    ? event.underlying
    : event.symbol;
}

/** Long call exercise and short put assignment add shares; the other two deliver them. */
export function optionSettlementAddsShares(event: OptionExercise | OptionAssignment): boolean {
  const long = event.type === "OPTION_EXERCISE";
  return long === (event.right === "CALL");
}

export function isShareChangingEvent(event: LedgerEvent, symbol: string): event is ShareChangingEvent {
  const key = normalizeHoldingSymbol(symbol);
  switch (event.type) {
    case "BUY":
    case "SELL":
    case "STOCK_SPLIT":
    case "IN_KIND_CONTRIBUTION":
    case "OPTION_EXERCISE":
    case "OPTION_ASSIGNMENT":
      return normalizeHoldingSymbol(eventSymbol(event)) === key;
    default:
      return false;
  }
}

export function isPurchaseActivity(event: ShareChangingEvent): boolean {
  switch (event.type) {
    case "BUY":
    case "IN_KIND_CONTRIBUTION":
      return true;
    case "OPTION_EXERCISE":
    case "OPTION_ASSIGNMENT":
      return optionSettlementAddsShares(event);
    default:
      return false;
  }
}

/** Chronological share-changing events for one ticker; display order is applied by the caller. */
export function holdingActivityEvents(
  events: readonly LedgerEvent[],
  symbol: string,
  filter: HoldingActivityFilter = "ALL",
): ShareChangingEvent[] {
  return events.filter((event): event is ShareChangingEvent => {
    if (!isShareChangingEvent(event, symbol)) return false;
    return filter === "ALL" || isPurchaseActivity(event);
  });
}

export function holdingActivityShares(event: ShareChangingEvent): number | null {
  switch (event.type) {
    case "BUY":
    case "SELL":
    case "IN_KIND_CONTRIBUTION":
      return event.quantity;
    case "STOCK_SPLIT":
      return null;
    case "OPTION_EXERCISE":
    case "OPTION_ASSIGNMENT":
      return event.contracts * event.multiplier;
  }
}

export function holdingActivityPriceUsd(event: ShareChangingEvent): number | null {
  switch (event.type) {
    case "BUY":
    case "SELL":
    case "IN_KIND_CONTRIBUTION":
      return event.priceUsd;
    case "STOCK_SPLIT":
      return null;
    case "OPTION_EXERCISE":
    case "OPTION_ASSIGNMENT":
      return event.strike;
  }
}

export function holdingActivityFeeUsd(event: ShareChangingEvent): number | null {
  switch (event.type) {
    case "BUY":
    case "SELL":
    case "OPTION_EXERCISE":
    case "OPTION_ASSIGNMENT":
      return event.feeUsd;
    default:
      return null;
  }
}

/** Cash or acquisition value shown on the activity row. Splits have no cash amount. */
export function holdingActivityAmountUsd(event: ShareChangingEvent): number | null {
  switch (event.type) {
    case "BUY":
      return event.quantity * event.priceUsd + event.feeUsd;
    case "SELL":
      return event.quantity * event.priceUsd - event.feeUsd;
    case "IN_KIND_CONTRIBUTION":
      return event.quantity * event.priceUsd;
    case "STOCK_SPLIT":
      return null;
    case "OPTION_EXERCISE":
    case "OPTION_ASSIGNMENT": {
      const notional = event.contracts * event.multiplier * event.strike;
      return optionSettlementAddsShares(event) ? notional + event.feeUsd : notional - event.feeUsd;
    }
  }
}
