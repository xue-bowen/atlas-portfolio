import { useState } from "react";
import type { LedgerEvent } from "../domain/ledger";
import { useI18n } from "../i18n/useI18n";
import { EtfHoldingsPanel } from "./EtfHoldingsPanel";
import { HoldingActivityPanel } from "./HoldingActivityPanel";

interface HoldingExpandedPanelProps {
  symbol: string;
  events: readonly LedgerEvent[];
  quantity: number;
  averageCostUsd: number;
  costUsd: number;
  tradingViewUrl?: string;
  formatUsd: (value: number) => string;
  showEtfHoldings: boolean;
  etfHoldingsEndpoint: string;
}

export function HoldingExpandedPanel({
  symbol,
  events,
  quantity,
  averageCostUsd,
  costUsd,
  tradingViewUrl,
  formatUsd,
  showEtfHoldings,
  etfHoldingsEndpoint,
}: HoldingExpandedPanelProps) {
  const { t } = useI18n();
  const [tab, setTab] = useState<"activity" | "holdings">("activity");

  return (
    <div className="holding-expanded">
      {showEtfHoldings && (
        <div className="holding-activity-filter" role="tablist" aria-label={t("positions.holdingDetailTabs")}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "activity"}
            aria-pressed={tab === "activity"}
            onClick={() => setTab("activity")}
          >
            {t("positions.activityHeading")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "holdings"}
            aria-pressed={tab === "holdings"}
            onClick={() => setTab("holdings")}
          >
            {t("positions.etfHoldingsTab")}
          </button>
        </div>
      )}
      {(!showEtfHoldings || tab === "activity") && (
        <HoldingActivityPanel
          symbol={symbol}
          events={events}
          quantity={quantity}
          averageCostUsd={averageCostUsd}
          costUsd={costUsd}
          tradingViewUrl={tradingViewUrl}
          formatUsd={formatUsd}
        />
      )}
      {showEtfHoldings && tab === "holdings" && (
        <EtfHoldingsPanel symbol={symbol} endpoint={etfHoldingsEndpoint} />
      )}
    </div>
  );
}
