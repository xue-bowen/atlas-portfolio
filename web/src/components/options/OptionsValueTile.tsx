import type { OptionsValuation } from "../../domain/options/calculateOptionsValuation";
import type { PortfolioValuation } from "../../domain/calculatePortfolioValuation";
import { useI18n } from "../../i18n/useI18n";

/** "Options (net)" line in the total-value grid; hidden without open contracts. */
export function OptionsValueTile({
  valuation,
  portfolioValuation,
}: {
  valuation: OptionsValuation;
  portfolioValuation: PortfolioValuation;
}) {
  const { t, fmt } = useI18n();
  if (valuation.positions.length === 0) return null;
  const usd = portfolioValuation.optionsNetValueUsd;
  return (
    <div className="option-value-tile">
      <dt>{t("options.valuation.tileLabel")}</dt>
      <dd className={usd !== undefined && usd < 0 ? "option-negative" : undefined}>
        {usd === undefined ? t("options.table.unavailable") : fmt.money(usd, "USD")}
      </dd>
      <small>{t("options.valuation.tileDetail", { count: valuation.positions.length })}</small>
    </div>
  );
}
