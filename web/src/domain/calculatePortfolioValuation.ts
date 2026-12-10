import type { CashValuation } from "./calculateCashValuation";
import type { HoldingsValuation } from "./calculateHoldingsValuation";
import type { OptionsValuation } from "./options/calculateOptionsValuation";

export type PortfolioValuationUnavailableReason =
  | "CASH_VALUATION_INCOMPLETE"
  | "SECURITY_COVERAGE_INCOMPLETE"
  | "OPTION_MARK_MISSING"
  | "USD_CNY_RATE_UNAVAILABLE";

export interface PortfolioValuationInput {
  cashValuation: CashValuation;
  holdingsValuation: HoldingsValuation;
  /** Open option contracts; omitted or empty when there are none. */
  optionsValuation?: OptionsValuation;
  usdCnyRate?: number;
}

export interface PortfolioValuation {
  coveredSecuritiesMarketValueUsd: number;
  coveredSecuritiesMarketValueCny?: number;
  totalSecuritiesMarketValueUsd?: number;
  totalSecuritiesMarketValueCny?: number;
  totalCashValueCny?: number;
  totalPortfolioValueCny?: number;
  /** Long option value minus short option liability (0 without options). */
  optionsNetValueUsd?: number;
  optionsNetValueCny?: number;
  unavailableReasons: PortfolioValuationUnavailableReason[];
}

function translateUsdValue(
  amountUsd: number,
  usdCnyRate: number | undefined,
): number | undefined {
  if (amountUsd === 0) {
    return 0;
  }

  return usdCnyRate !== undefined &&
    Number.isFinite(usdCnyRate) &&
    usdCnyRate > 0
    ? amountUsd * usdCnyRate
    : undefined;
}

export function calculatePortfolioValuation({
  cashValuation,
  holdingsValuation,
  optionsValuation,
  usdCnyRate,
}: PortfolioValuationInput): PortfolioValuation {
  const hasOptions = (optionsValuation?.positions.length ?? 0) > 0;
  const optionsNetValueUsd = hasOptions ? optionsValuation!.netValueUsd : 0;
  const optionsNetValueCny =
    optionsNetValueUsd === undefined ? undefined : translateUsdValue(optionsNetValueUsd, usdCnyRate);
  const coveredSecuritiesMarketValueCny = translateUsdValue(
    holdingsValuation.coveredMarketValueUsd,
    usdCnyRate,
  );
  const totalSecuritiesMarketValueUsd =
    holdingsValuation.totalMarketValueUsd;
  const totalSecuritiesMarketValueCny =
    totalSecuritiesMarketValueUsd === undefined
      ? undefined
      : translateUsdValue(totalSecuritiesMarketValueUsd, usdCnyRate);
  const unavailableReasons: PortfolioValuationUnavailableReason[] = [];

  if (cashValuation.totalCashValueCny === undefined) {
    unavailableReasons.push("CASH_VALUATION_INCOMPLETE");
  }

  if (totalSecuritiesMarketValueUsd === undefined) {
    unavailableReasons.push("SECURITY_COVERAGE_INCOMPLETE");
  }

  if (optionsNetValueUsd === undefined) {
    unavailableReasons.push("OPTION_MARK_MISSING");
  }

  if (
    (holdingsValuation.totalPositionCount > 0 || hasOptions) &&
    (totalSecuritiesMarketValueCny === undefined ||
      (optionsNetValueUsd !== undefined && optionsNetValueCny === undefined)) &&
    (usdCnyRate === undefined ||
      !Number.isFinite(usdCnyRate) ||
      usdCnyRate <= 0)
  ) {
    unavailableReasons.push("USD_CNY_RATE_UNAVAILABLE");
  }

  const totalPortfolioValueCny =
    cashValuation.totalCashValueCny !== undefined &&
    totalSecuritiesMarketValueCny !== undefined &&
    optionsNetValueCny !== undefined
      ? cashValuation.totalCashValueCny + totalSecuritiesMarketValueCny + optionsNetValueCny
      : undefined;

  return {
    coveredSecuritiesMarketValueUsd:
      holdingsValuation.coveredMarketValueUsd,
    coveredSecuritiesMarketValueCny,
    totalSecuritiesMarketValueUsd,
    totalSecuritiesMarketValueCny,
    totalCashValueCny: cashValuation.totalCashValueCny,
    totalPortfolioValueCny,
    ...(hasOptions ? { optionsNetValueUsd, optionsNetValueCny } : {}),
    unavailableReasons,
  };
}
