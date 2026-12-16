import type { AutoSplitCandidate, SplitConfirmation, SplitNotice } from "../domain/splitCandidates";
import { AutoSplitSettings } from "./AutoSplitSettings";
import type { MessageKey } from "../i18n/messages";
import { useI18n } from "../i18n/useI18n";

function formatShareQuantity(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 1e4) / 1e4;
  return rounded.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 4 });
}

interface Props {
  applied: readonly AutoSplitCandidate[];
  confirmations: readonly SplitConfirmation[];
  optionNotices: readonly SplitNotice[];
  onUndo: (eventId: string) => void;
  onApply: (item: SplitConfirmation) => void;
  onIgnore: (symbol: string, date: string) => void;
  onDismissApplied: () => void;
  busy?: boolean;
}

export function AutoSplitNotices({
  applied, confirmations, optionNotices, onUndo, onApply, onIgnore, onDismissApplied, busy = false,
}: Props) {
  const { t } = useI18n();
  if (applied.length === 0 && confirmations.length === 0 && optionNotices.length === 0) return null;
  const reviewCount = confirmations.length;
  const optionCount = optionNotices.length;
  return (
    <div className="auto-split-notices" data-testid="auto-split-notices">
      {applied.length > 0 && (
        <section className="auto-split-banner" role="status" data-testid="auto-split-banner">
          <ul>
            {applied.map((item) => {
              const reverse = item.event.newShares < item.event.oldShares;
              return (
                <li key={item.event.id}>
                  <p>
                    {t(reverse ? "autoSplit.appliedReverse" : "autoSplit.appliedSplit", {
                      symbol: item.event.symbol,
                      ratio: t("autoSplit.ratio", { newShares: item.event.newShares, oldShares: item.event.oldShares }),
                      date: item.event.occurredAt,
                      before: formatShareQuantity(item.before.quantity),
                      after: formatShareQuantity(item.after.quantity),
                    })}
                  </p>
                  {item.fractionalShares && <p className="auto-split-note">{t("autoSplit.fractional")}</p>}
                  <button type="button" onClick={() => onUndo(item.event.id)} disabled={busy}>{t("autoSplit.undo")}</button>
                </li>
              );
            })}
          </ul>
          <button type="button" onClick={onDismissApplied}>{t("autoSplit.dismiss")}</button>
        </section>
      )}
      {(reviewCount > 0 || optionCount > 0) && (
        <details className="auto-split-review" open data-testid="auto-split-review">
          <summary>
            {reviewCount > 0 && t(reviewCount === 1 ? "autoSplit.reviewOne" : "autoSplit.needsReview", { count: reviewCount })}
            {reviewCount > 0 && optionCount > 0 && " · "}
            {optionCount > 0 && t(optionCount === 1 ? "autoSplit.openOptionsOne" : "autoSplit.openOptionsCount", { count: optionCount })}
          </summary>
          <ul>
            {confirmations.map((item) => (
              <li key={`${item.symbol}-${item.date}`}>
                <p>
                  {item.symbol} · {item.date}
                  {item.newShares !== undefined && item.oldShares !== undefined && (
                    <> · {t("autoSplit.ratio", { newShares: item.newShares, oldShares: item.oldShares })}</>
                  )}
                </p>
                <p className="auto-split-note">{t("autoSplit.sourceRatio", { ratio: item.rawRatio })}</p>
                <p>{t(`autoSplit.reason.${item.reason}` satisfies MessageKey)}</p>
                {item.sharesBefore !== undefined && item.sharesAfter !== undefined && (
                  <p>{t("autoSplit.sharesChange", {
                    before: formatShareQuantity(item.sharesBefore),
                    after: formatShareQuantity(item.sharesAfter),
                  })}</p>
                )}
                <div className="auto-split-actions">
                  {item.newShares !== undefined && item.oldShares !== undefined && (
                    <button type="button" className="auto-split-apply" onClick={() => onApply(item)} disabled={busy}>
                      {t("autoSplit.apply")}
                    </button>
                  )}
                  <button type="button" onClick={() => onIgnore(item.symbol, item.date)} disabled={busy}>{t("autoSplit.ignore")}</button>
                </div>
              </li>
            ))}
            {optionNotices.map((item) => (
              <li key={`option-${item.symbol}-${item.date}`}>
                <p>{item.symbol} · {item.date} · {t("autoSplit.ratio", { newShares: item.newShares, oldShares: item.oldShares })}</p>
                <p className="auto-split-note">{t("autoSplit.sourceRatio", { ratio: item.rawRatio })}</p>
                <p>{t("autoSplit.reason.openOptions", { symbol: item.symbol })}</p>
                <button type="button" onClick={() => onIgnore(item.symbol, item.date)} disabled={busy}>{t("autoSplit.ignore")}</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** Dev-only fixture screen for screenshots. Anonymous numbers, not a personal ledger. */
export function AutoSplitFixtureScreen() {
  const { t } = useI18n();
  const applied: AutoSplitCandidate[] = [{
    event: {
      id: "auto-split-NVDA-2024-06-10",
      occurredAt: "2024-06-10",
      accountId: "anonymous",
      type: "STOCK_SPLIT",
      symbol: "NVDA",
      newShares: 10,
      oldShares: 1,
    },
    before: { quantity: 20, costUsd: 2400, usdCash: 1000, totalFeesUsd: 0, realizedPnlUsd: 0 },
    after: { quantity: 200, costUsd: 2400, usdCash: 1000, totalFeesUsd: 0, realizedPnlUsd: 0 },
    fractionalShares: false,
  }, {
    event: {
      id: "auto-split-AMC-2023-08-24",
      occurredAt: "2023-08-24",
      accountId: "anonymous",
      type: "STOCK_SPLIT",
      symbol: "AMC",
      newShares: 1,
      oldShares: 10,
    },
    before: { quantity: 15, costUsd: 120, usdCash: 1000, totalFeesUsd: 0, realizedPnlUsd: 0 },
    after: { quantity: 1.5, costUsd: 120, usdCash: 1000, totalFeesUsd: 0, realizedPnlUsd: 0 },
    fractionalShares: true,
  }];
  const confirmations: SplitConfirmation[] = [{
    symbol: "GE",
    date: "2023-01-04",
    rawRatio: "1281:1000",
    newShares: 1281,
    oldShares: 1000,
    reason: "suspiciousRatio",
    sharesBefore: 80,
    sharesAfter: 102.48,
  }];
  const optionNotices: SplitNotice[] = [{
    symbol: "XYZ",
    date: "2026-11-10",
    rawRatio: "2:1",
    newShares: 2,
    oldShares: 1,
    reason: "openOptions",
  }];
  const noop = () => {};
  return (
    <main className="app-shell auto-split-preview">
      <div className="app-content">
        <header className="dashboard-header page-section">
          <h1>{t("app.name")}</h1>
        </header>
        <AutoSplitNotices
          applied={applied}
          confirmations={confirmations}
          optionNotices={optionNotices}
          onUndo={noop}
          onApply={noop}
          onIgnore={noop}
          onDismissApplied={noop}
        />
        <section className="page-section settings-panel">
          <AutoSplitSettings
            enabled
            yahooAvailable
            lastCheckedAt="2026-12-15T06:00:00.000Z"
            ignored={[{ symbol: "GE", date: "2024-04-02" }]}
            unmappedCount={1}
            onEnabledChange={noop}
            onCheckNow={noop}
            onRestore={noop}
          />
        </section>
      </div>
    </main>
  );
}
