import { useState } from "react";
import {
  holdingActivityAmountUsd,
  holdingActivityEvents,
  holdingActivityFeeUsd,
  holdingActivityPriceUsd,
  holdingActivityShares,
  type HoldingActivityFilter,
  type ShareChangingEvent,
} from "../domain/holdingActivity";
import type { LedgerEvent } from "../domain/ledger";
import { useI18n } from "../i18n/useI18n";
import { PagedListFooter } from "./PagedListControls";
import {
  DEFAULT_PAGE_SIZE,
  newestFirst,
  nextRequestedCount,
  visibleRowCount,
} from "./pagedWindow";

interface HoldingActivityPanelProps {
  symbol: string;
  /** Chronological ledger; display order is newest first. */
  events: readonly LedgerEvent[];
  quantity: number;
  averageCostUsd: number;
  costUsd: number;
  tradingViewUrl?: string;
  formatUsd: (value: number) => string;
}

function activityDetail(
  event: ShareChangingEvent,
  formatUsd: (value: number) => string,
  formatShares: (value: number) => string,
  splitLabel: (newShares: number, oldShares: number) => string,
): string {
  if (event.type === "STOCK_SPLIT") {
    return splitLabel(event.newShares, event.oldShares);
  }
  const shares = holdingActivityShares(event);
  const price = holdingActivityPriceUsd(event);
  if (shares === null || price === null) return "";
  return `${formatShares(shares)} @ ${formatUsd(price)}`;
}

export function HoldingActivityPanel({
  symbol,
  events,
  quantity,
  averageCostUsd,
  costUsd,
  tradingViewUrl,
  formatUsd,
}: HoldingActivityPanelProps) {
  const { t, fmt } = useI18n();
  const [filter, setFilter] = useState<HoldingActivityFilter>("ALL");
  const [requested, setRequested] = useState(DEFAULT_PAGE_SIZE);
  const filtered = newestFirst(holdingActivityEvents(events, symbol, filter));
  const shown = visibleRowCount(filtered.length, requested);
  const rows = filtered.slice(0, shown);

  return (
    <div className="holding-activity">
      <div className="holding-activity-header">
        <div>
          <p className="holding-activity-heading">{t("positions.activityHeading")}</p>
          <p className="holding-activity-summary">
            {t("positions.activitySummary", {
              quantity: fmt.shares(quantity),
              cost: formatUsd(averageCostUsd),
              basis: formatUsd(costUsd),
            })}
          </p>
        </div>
        {tradingViewUrl && (
          <a
            className="holding-activity-chart"
            href={tradingViewUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("positions.viewSymbolOnTradingView", { symbol })}
          >
            {t("positions.viewOnTradingView")}
          </a>
        )}
      </div>
      <div className="holding-activity-filter" role="group" aria-label={t("positions.activityFilter")}>
        <button
          type="button"
          aria-pressed={filter === "ALL"}
          onClick={() => {
            setFilter("ALL");
            setRequested(DEFAULT_PAGE_SIZE);
          }}
        >
          {t("positions.activityFilterAll")}
        </button>
        <button
          type="button"
          aria-pressed={filter === "PURCHASES"}
          onClick={() => {
            setFilter("PURCHASES");
            setRequested(DEFAULT_PAGE_SIZE);
          }}
        >
          {t("positions.activityFilterPurchases")}
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="holding-activity-empty">{t("positions.activityEmpty")}</p>
      ) : (
        <ul className="holding-activity-list">
          {rows.map((event) => {
            const amount = holdingActivityAmountUsd(event);
            const fee = holdingActivityFeeUsd(event);
            return (
              <li key={event.id} className="holding-activity-row">
                <div className="holding-activity-copy">
                  <span className="holding-activity-title">
                    <span className="holding-activity-badge">{t(`eventType.${event.type}`)}</span>
                    {event.type === "STOCK_SPLIT" && event.id.startsWith("auto-split-") && (
                      <span className="auto-split-badge">{t("autoSplit.badge")}</span>
                    )}
                  </span>
                  <span className="holding-activity-sub">
                    <span className="ledger-row-date">{event.occurredAt}</span>
                    {activityDetail(event, formatUsd, fmt.shares, (newShares, oldShares) =>
                      t("positions.activitySplitRatio", { newShares, oldShares }),
                    )}
                  </span>
                  {fee !== null && fee > 0 && (
                    <span className="holding-activity-fee">
                      {t("positions.activityFee", { amount: formatUsd(fee) })}
                    </span>
                  )}
                  {event.note && <span className="holding-activity-note">{event.note}</span>}
                </div>
                {amount !== null && (
                  <span className="holding-activity-amount">{formatUsd(amount)}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <PagedListFooter
        shown={shown}
        total={filtered.length}
        summaryKey="positions.activityShowing"
        onChange={(action) => setRequested(nextRequestedCount(action, shown, filtered.length))}
      />
    </div>
  );
}
