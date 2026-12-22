import { useRef, useState, type KeyboardEvent } from "react";
import { createTradingViewSymbolUrl } from "../data/tradingViewLink";
import type { HoldingsValuationPosition } from "../domain/calculateHoldingsValuation";
import type { LedgerEvent } from "../domain/ledger";
import { useI18n } from "../i18n/useI18n";
import { HoldingExpandedPanel } from "./HoldingExpandedPanel";
import {
  holdingQuoteAlert,
  type PositionQuoteStates,
} from "./holdingQuoteAlert";
import { SecurityLogo } from "./SecurityLogo";
import { signedClassName, signedMoney, signedRatio } from "./signedAmount";

interface HoldingsListProps {
  positions: readonly HoldingsValuationPosition[];
  ledger: readonly LedgerEvent[];
  quoteStates: PositionQuoteStates;
  formatUsd: (value: number) => string;
  etfHoldingsEndpoint?: string;
}

function panelId(symbol: string): string {
  return `holding-activity-${symbol}`;
}

export function HoldingsList({
  positions,
  ledger,
  quoteStates,
  formatUsd,
  etfHoldingsEndpoint = "",
}: HoldingsListProps) {
  const { t, tRef, fmt } = useI18n();
  const [expandedSymbol, setExpandedSymbol] = useState<string | null>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const openSymbol = expandedSymbol && positions.some((position) => position.symbol === expandedSymbol)
    ? expandedSymbol
    : null;

  function collapse(symbol: string) {
    setExpandedSymbol(null);
    buttonRefs.current[symbol]?.focus();
  }

  function onItemKeyDown(event: KeyboardEvent<HTMLLIElement>, symbol: string, expanded: boolean) {
    if (event.key === "Escape" && expanded) {
      event.preventDefault();
      collapse(symbol);
    }
  }

  return (
    <ul className="holdings-list">
      {positions.map((position) => {
        const quoteState = quoteStates[position.symbol];
        const tradingViewUrl = position.security
          ? createTradingViewSymbolUrl(position.security)
          : undefined;
        const alert = holdingQuoteAlert(position, quoteState, t, tRef);
        const pnl = position.status === "VALUED"
          ? signedMoney(formatUsd, position.unrealizedPnlUsd)
          : null;
        const pnlPercent = position.status === "VALUED" && position.costUsd > 0
          ? signedRatio((ratio) => fmt.percent(ratio), position.unrealizedPnlUsd / position.costUsd)
          : null;
        const pnlText = pnl ? (pnlPercent ? `${pnl.text} · ${pnlPercent.text}` : pnl.text) : "—";
        const expanded = openSymbol === position.symbol;
        const activityId = panelId(position.symbol);

        return (
          <li
            key={position.symbol}
            className="holding-item"
            data-testid={`holding-valuation-${position.symbol}`}
            onKeyDown={(event) => onItemKeyDown(event, position.symbol, expanded)}
          >
            <button
              type="button"
              className="holding-row"
              aria-expanded={expanded}
              aria-controls={activityId}
              aria-label={t(expanded ? "positions.collapseActivity" : "positions.expandActivity", {
                symbol: position.symbol,
              })}
              ref={(node) => {
                buttonRefs.current[position.symbol] = node;
              }}
              onClick={() => setExpandedSymbol(expanded ? null : position.symbol)}
            >
              <SecurityLogo
                symbol={position.symbol}
                lookupSymbol={position.security?.symbol}
              />
              <span className="holding-row-body">
                <span className="holding-line">
                  <span className="holding-identity">
                    <span className="holding-ticker">{position.symbol}</span>
                    {alert && (
                      <span className="holding-status-chip">
                        <span className="status-dot" data-status={alert.status} aria-hidden="true" />
                        {alert.label}
                      </span>
                    )}
                  </span>
                  <span className="holding-market">
                    {position.status === "VALUED" ? formatUsd(position.marketValueUsd) : "—"}
                  </span>
                </span>
                <span className="holding-line">
                  <span className="holding-sub">
                    {t("positions.rowDetail", {
                      quantity: fmt.shares(position.quantity),
                      cost: formatUsd(position.averageCostUsd),
                    })}
                  </span>
                  <span
                    className={pnl ? `holding-pnl ${signedClassName(pnl.tone)}` : "holding-pnl signed-flat"}
                    aria-label={pnl
                      ? t(pnlPercent ? "positions.pnlLabelPercent" : "positions.pnlLabel", {
                          amount: pnl.text,
                          percent: pnlPercent?.text ?? "",
                        })
                      : undefined}
                  >
                    {pnlText}
                  </span>
                </span>
              </span>
              <span className="holding-chevron" aria-hidden="true" />
            </button>
            {expanded && (
              <div id={activityId}>
                <HoldingExpandedPanel
                  symbol={position.symbol}
                  events={ledger}
                  quantity={position.quantity}
                  averageCostUsd={position.averageCostUsd}
                  costUsd={position.costUsd}
                  tradingViewUrl={tradingViewUrl}
                  formatUsd={formatUsd}
                  showEtfHoldings={
                    position.security?.assetType === "ETF" && position.security.currency === "USD"
                  }
                  etfHoldingsEndpoint={etfHoldingsEndpoint}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
