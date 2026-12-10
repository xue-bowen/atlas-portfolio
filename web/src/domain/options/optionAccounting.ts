import type { OptionLedgerEvent } from "../ledger";
import {
  addCalendarDays,
  assertValidOptionContract,
  isValidContractCount,
  optionContractKey,
  pickOptionContract,
  roundUsd,
  type OptionContract,
} from "./optionContract";
import { OptionLedgerError } from "./optionErrors";
import { optionContractRef } from "./describeOptionEvent";

export type OptionSide = "LONG" | "SHORT";

export interface OptionPositionBalance {
  key: string;
  contract: OptionContract;
  side: OptionSide;
  /** Open contracts, always > 0. */
  contracts: number;
  /** LONG: premium paid including fees. SHORT: premium received net of fees. */
  openAmountUsd: number;
  /** First opening date of the current position. */
  openedOn: string;
}

/** Exercise and assignment may be booked a few days after expiry (broker posting lag). */
export const SETTLEMENT_GRACE_DAYS = 3;

export type StockLeg =
  | { kind: "ADD"; symbol: string; shares: number; costUsd: number }
  | {
      kind: "REMOVE";
      symbol: string;
      shares: number;
      /** Proceeds used for realized P/L: cash received adjusted by the folded-in premium. */
      proceedsForPnlUsd: number;
    };

export interface OptionEventEffect {
  /** Signed change of USD cash. */
  cashUsd: number;
  /** Realized option P/L from closing trades and expirations. */
  realizedOptionPnlUsd: number;
  feeUsd: number;
  stockLeg?: StockLeg;
}

function assertNumber(value: number, positive: boolean, key: "options.errors.invalidPremium" | "options.errors.invalidFee"): void {
  if (typeof value !== "number" || !Number.isFinite(value) || (positive ? value <= 0 : value < 0)) {
    throw new OptionLedgerError(key);
  }
}

function contractLabel(contract: OptionContract) {
  return optionContractRef(contract);
}

/**
 * Applies one option event to the open option positions (mutating the map)
 * and returns its cash, realized P/L and share effects. Average cost per
 * contract; one net side per contract.
 */
export function applyOptionEvent(
  positions: Map<string, OptionPositionBalance>,
  event: OptionLedgerEvent,
): OptionEventEffect {
  const contract = pickOptionContract(event);
  assertValidOptionContract(contract);
  if (!isValidContractCount(event.contracts)) {
    throw new OptionLedgerError("options.errors.invalidContracts");
  }
  const fee = "feeUsd" in event ? event.feeUsd : 0;
  assertNumber(fee, false, "options.errors.invalidFee");

  const key = optionContractKey(contract);
  const label = contractLabel(contract);
  const position = positions.get(key);
  const n = event.contracts;
  const shares = n * contract.multiplier;
  const date = event.occurredAt;

  const share = (open: OptionPositionBalance) =>
    open.contracts === n ? open.openAmountUsd : roundUsd((open.openAmountUsd * n) / open.contracts);
  const reduce = (open: OptionPositionBalance, amount: number) => {
    open.contracts -= n;
    open.openAmountUsd = roundUsd(open.openAmountUsd - amount);
    if (open.contracts === 0) positions.delete(key);
  };
  const requireOpen = (side: OptionSide | undefined) => {
    const open = position && (side === undefined || position.side === side) ? position : undefined;
    const openContracts = open?.contracts ?? 0;
    if (!open || openContracts < n) {
      throw new OptionLedgerError(
        side === "SHORT" ? "options.errors.exceedsShort" : side === "LONG" ? "options.errors.exceedsLong" : "options.errors.exceedsOpen",
        { contract: label, date, requested: n, open: openContracts },
      );
    }
    return open;
  };

  switch (event.type) {
    case "OPTION_TRADE": {
      assertNumber(event.premiumUsd, true, "options.errors.invalidPremium");
      if (date > contract.expiry) {
        throw new OptionLedgerError("options.errors.tradeAfterExpiry", { contract: label, date });
      }
      const amount = roundUsd(shares * event.premiumUsd);
      switch (event.action) {
        case "BUY_TO_OPEN":
        case "SELL_TO_OPEN": {
          const side: OptionSide = event.action === "BUY_TO_OPEN" ? "LONG" : "SHORT";
          if (position && position.side !== side) {
            throw new OptionLedgerError(
              side === "LONG" ? "options.errors.openAgainstShort" : "options.errors.openAgainstLong",
              { contract: label, date },
            );
          }
          const openAmount = side === "LONG" ? roundUsd(amount + fee) : roundUsd(amount - fee);
          if (openAmount <= 0) {
            throw new OptionLedgerError("options.errors.feeExceedsPremium", { contract: label, date });
          }
          const next = position ?? { key, contract, side, contracts: 0, openAmountUsd: 0, openedOn: date };
          next.contracts += n;
          next.openAmountUsd = roundUsd(next.openAmountUsd + openAmount);
          positions.set(key, next);
          return {
            cashUsd: side === "LONG" ? -(amount + fee) : amount - fee,
            realizedOptionPnlUsd: 0,
            feeUsd: fee,
          };
        }
        case "SELL_TO_CLOSE": {
          const open = requireOpen("LONG");
          const cost = share(open);
          reduce(open, cost);
          return { cashUsd: amount - fee, realizedOptionPnlUsd: roundUsd(amount - fee - cost), feeUsd: fee };
        }
        case "BUY_TO_CLOSE": {
          const open = requireOpen("SHORT");
          const credit = share(open);
          reduce(open, credit);
          return { cashUsd: -(amount + fee), realizedOptionPnlUsd: roundUsd(credit - amount - fee), feeUsd: fee };
        }
        default:
          throw new OptionLedgerError("options.errors.invalidAction");
      }
    }

    case "OPTION_EXPIRATION": {
      if (date < contract.expiry) {
        throw new OptionLedgerError("options.errors.expirationBeforeExpiry", { contract: label, date });
      }
      const open = requireOpen(undefined);
      const amount = share(open);
      reduce(open, amount);
      return {
        cashUsd: 0,
        realizedOptionPnlUsd: open.side === "LONG" ? -amount : amount,
        feeUsd: 0,
      };
    }

    case "OPTION_EXERCISE":
    case "OPTION_ASSIGNMENT": {
      if (date > addCalendarDays(contract.expiry, SETTLEMENT_GRACE_DAYS)) {
        throw new OptionLedgerError("options.errors.settlementAfterExpiry", {
          contract: label,
          date,
          days: SETTLEMENT_GRACE_DAYS,
        });
      }
      const side: OptionSide = event.type === "OPTION_EXERCISE" ? "LONG" : "SHORT";
      const open = requireOpen(side);
      const premium = share(open);
      reduce(open, premium);
      const notional = roundUsd(shares * contract.strike);
      // Shares are bought by a long call or a short put, sold by a long put or a short call.
      const buysShares = (side === "LONG") === (contract.right === "CALL");
      if (buysShares) {
        const costUsd = roundUsd(side === "LONG" ? notional + fee + premium : notional + fee - premium);
        if (costUsd < 0) {
          throw new OptionLedgerError("options.errors.negativeShareCost", { contract: label, date });
        }
        return {
          cashUsd: -(notional + fee),
          realizedOptionPnlUsd: 0,
          feeUsd: fee,
          stockLeg: { kind: "ADD", symbol: contract.underlying, shares, costUsd },
        };
      }
      return {
        cashUsd: notional - fee,
        realizedOptionPnlUsd: 0,
        feeUsd: fee,
        stockLeg: {
          kind: "REMOVE",
          symbol: contract.underlying,
          shares,
          proceedsForPnlUsd: roundUsd(side === "LONG" ? notional - fee - premium : notional - fee + premium),
        },
      };
    }
  }
}

export function sortOptionPositions(positions: Iterable<OptionPositionBalance>): OptionPositionBalance[] {
  return [...positions].sort(
    (a, b) =>
      a.contract.expiry.localeCompare(b.contract.expiry) ||
      a.contract.underlying.localeCompare(b.contract.underlying) ||
      a.contract.strike - b.contract.strike ||
      a.contract.right.localeCompare(b.contract.right),
  );
}
