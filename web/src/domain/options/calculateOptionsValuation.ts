import type { PositionBalance } from "../calculateBalances";
import type { PositionSecurityMapping } from "../calculateHoldingsValuation";
import type { LedgerEvent } from "../ledger";
import type { SecurityQuote } from "../marketData";
import type { OptionPositionBalance } from "./optionAccounting";
import {
  calendarDaysBetween,
  intrinsicValuePerShare,
  occSymbol,
  roundUsd,
} from "./optionContract";
import {
  latestFillsByContract,
  resolveOptionMark,
  type OptionMark,
  type ResolvedOptionMark,
} from "./optionMarks";

/** Informational only — Atlas does not model margin or buying power. */
export type OptionCoverage = "COVERED" | "PARTLY_COVERED" | "CASH_SECURED" | "PARTLY_CASH_SECURED" | "NAKED";

export type Moneyness = "ITM" | "ATM" | "OTM";

export interface OptionPositionValuation extends OptionPositionBalance {
  occSymbol: string;
  /** Per share: openAmountUsd / (contracts × multiplier). */
  averagePremiumUsd: number;
  mark: ResolvedOptionMark;
  /** Signed: positive for long, negative (a liability) for short. Undefined when no mark. */
  valueUsd?: number;
  unrealizedPnlUsd?: number;
  daysToExpiry: number;
  underlyingPrice?: number;
  intrinsicPerShareUsd?: number;
  moneyness?: Moneyness;
  /** Breakeven underlying price at expiry. */
  breakevenUsd: number;
  /** Short positions only. */
  coverage?: OptionCoverage;
  /** Short positions only: contracts covered by shares or secured by cash. */
  coveredContracts?: number;
  /** Short puts: cash needed if assigned (strike × shares). */
  assignmentCashUsd?: number;
}

export interface OptionsValuation {
  positions: OptionPositionValuation[];
  /** Sum of long values minus short liabilities; undefined when any mark is missing. */
  netValueUsd?: number;
  longValueUsd: number;
  shortLiabilityUsd: number;
  unrealizedPnlUsd: number;
  missingCount: number;
  /** Positions valued with intrinsic value or a raised/expired mark. */
  estimatedCount: number;
  expiredUnresolvedCount: number;
  expiringSoonCount: number;
}

export interface OptionsValuationInput {
  optionPositions: readonly OptionPositionBalance[];
  stockPositions: readonly PositionBalance[];
  usdCash: number;
  /** Valuation date (US market date). */
  date: string;
  ledger: readonly LedgerEvent[];
  marks: readonly OptionMark[];
  securityMappings: readonly PositionSecurityMapping[];
  securityQuotes: readonly SecurityQuote[];
}

export const EXPIRING_SOON_DAYS = 7;

function underlyingPrices(
  mappings: readonly PositionSecurityMapping[],
  quotes: readonly SecurityQuote[],
): Map<string, number> {
  const prices = new Map<string, number>();
  for (const mapping of mappings) {
    const quote = quotes.find(
      (candidate) =>
        candidate.security.symbol.toUpperCase() === mapping.security.symbol.toUpperCase() &&
        candidate.security.exchange.toUpperCase() === mapping.security.exchange.toUpperCase() &&
        candidate.security.currency === "USD",
    );
    if (quote && Number.isFinite(quote.price) && quote.price > 0) {
      prices.set(mapping.positionSymbol.toUpperCase(), quote.price);
    }
  }
  return prices;
}

function moneynessOf(position: OptionPositionBalance, price: number): Moneyness {
  const { strike, right } = position.contract;
  if (Math.abs(price - strike) <= strike * 0.005) return "ATM";
  return (right === "CALL" ? price > strike : price < strike) ? "ITM" : "OTM";
}

/**
 * Coverage labels: shares cover short calls and USD cash secures short puts,
 * allocated whole contracts at a time, earliest expiry first; each share or
 * dollar is counted once.
 */
function coverageByKey(
  positions: readonly OptionPositionBalance[],
  stocks: readonly PositionBalance[],
  usdCash: number,
): Map<string, { coverage: OptionCoverage; covered: number }> {
  const result = new Map<string, { coverage: OptionCoverage; covered: number }>();
  const shares = new Map(stocks.map((stock) => [stock.symbol.toUpperCase(), stock.quantity]));
  let cash = usdCash;
  for (const position of positions) {
    if (position.side !== "SHORT") continue;
    const perContract = position.contract.multiplier;
    let covered: number;
    if (position.contract.right === "CALL") {
      const available = shares.get(position.contract.underlying) ?? 0;
      covered = Math.min(position.contracts, Math.floor((available + 1e-9) / perContract));
      shares.set(position.contract.underlying, available - covered * perContract);
    } else {
      const needed = position.contract.strike * perContract;
      covered = Math.min(position.contracts, Math.max(0, Math.floor((cash + 1e-6) / needed)));
      cash -= covered * needed;
    }
    const full = covered === position.contracts;
    const coverage: OptionCoverage =
      covered === 0
        ? "NAKED"
        : position.contract.right === "CALL"
          ? full ? "COVERED" : "PARTLY_COVERED"
          : full ? "CASH_SECURED" : "PARTLY_CASH_SECURED";
    result.set(position.key, { coverage, covered });
  }
  return result;
}

export function calculateOptionsValuation(input: OptionsValuationInput): OptionsValuation {
  const prices = underlyingPrices(input.securityMappings, input.securityQuotes);
  const fills = latestFillsByContract(input.ledger, input.date);
  const coverage = coverageByKey(input.optionPositions, input.stockPositions, input.usdCash);

  let longValueUsd = 0;
  let shortLiabilityUsd = 0;
  let unrealizedPnlUsd = 0;
  let missingCount = 0;
  let estimatedCount = 0;
  let expiredUnresolvedCount = 0;
  let expiringSoonCount = 0;

  const positions = input.optionPositions.map((position): OptionPositionValuation => {
    const { contract } = position;
    const units = position.contracts * contract.multiplier;
    const underlyingPrice = prices.get(contract.underlying);
    const mark = resolveOptionMark({
      contract,
      date: input.date,
      marks: input.marks,
      latestFill: fills.get(position.key),
      underlyingPrice,
    });
    const averagePremiumUsd = position.openAmountUsd / units;
    const daysToExpiry = calendarDaysBetween(input.date, contract.expiry);
    const breakevenUsd =
      contract.right === "CALL" ? contract.strike + averagePremiumUsd : contract.strike - averagePremiumUsd;

    let valueUsd: number | undefined;
    let positionPnl: number | undefined;
    if (mark.markUsd !== undefined) {
      const gross = roundUsd(units * mark.markUsd);
      valueUsd = position.side === "LONG" ? gross : -gross;
      positionPnl = position.side === "LONG" ? gross - position.openAmountUsd : position.openAmountUsd - gross;
      if (position.side === "LONG") longValueUsd += gross;
      else shortLiabilityUsd += gross;
      unrealizedPnlUsd += positionPnl;
    } else {
      missingCount += 1;
    }
    if (mark.source === "INTRINSIC" || mark.raisedToIntrinsic) estimatedCount += 1;
    if (mark.expiredUnresolved) expiredUnresolvedCount += 1;
    else if (daysToExpiry <= EXPIRING_SOON_DAYS) expiringSoonCount += 1;

    const cover = coverage.get(position.key);
    return {
      ...position,
      occSymbol: occSymbol(contract),
      averagePremiumUsd,
      mark,
      valueUsd,
      unrealizedPnlUsd: positionPnl,
      daysToExpiry,
      underlyingPrice,
      intrinsicPerShareUsd:
        underlyingPrice === undefined ? undefined : intrinsicValuePerShare(contract, underlyingPrice),
      moneyness: underlyingPrice === undefined ? undefined : moneynessOf(position, underlyingPrice),
      breakevenUsd,
      ...(cover
        ? {
            coverage: cover.coverage,
            coveredContracts: cover.covered,
            ...(contract.right === "PUT" ? { assignmentCashUsd: contract.strike * units } : {}),
          }
        : {}),
    };
  });

  return {
    positions,
    netValueUsd: missingCount === 0 ? roundUsd(longValueUsd - shortLiabilityUsd) : undefined,
    longValueUsd,
    shortLiabilityUsd,
    unrealizedPnlUsd,
    missingCount,
    estimatedCount,
    expiredUnresolvedCount,
    expiringSoonCount,
  };
}
