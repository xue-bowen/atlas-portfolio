import type { AutoSplitFailureCode, IgnoredSplit } from "../data/autoSplitPreferences";
import { INTL_LOCALE } from "../i18n/locales";
import { useI18n } from "../i18n/useI18n";

interface Props {
  enabled: boolean;
  yahooAvailable: boolean;
  lastCheckedAt?: string;
  lastFailure?: { at: string; code: AutoSplitFailureCode };
  ignored: readonly IgnoredSplit[];
  unmappedCount: number;
  onEnabledChange: (enabled: boolean) => void;
  onCheckNow: () => void;
  onRestore: (symbol: string, date: string) => void;
  checkDisabled?: boolean;
}

export function AutoSplitSettings({
  enabled, yahooAvailable, lastCheckedAt, lastFailure, ignored, unmappedCount,
  onEnabledChange, onCheckNow, onRestore, checkDisabled = false,
}: Props) {
  const { t, locale } = useI18n();
  const checked = lastCheckedAt ? new Date(lastCheckedAt) : undefined;
  const checkedLabel = checked && Number.isFinite(checked.getTime())
    ? new Intl.DateTimeFormat(INTL_LOCALE[locale], { dateStyle: "medium", timeStyle: "short" }).format(checked)
    : t("autoSplit.lastCheckNever");
  return (
    <section className="settings-group auto-split-settings" data-testid="auto-split-settings" aria-labelledby="auto-split-settings-heading">
      <h3 id="auto-split-settings-heading" className="settings-heading">{t("autoSplit.settingsHeading")}</h3>
      <p className="settings-footnote">{t("autoSplit.settingsIntro")}</p>
      {!yahooAvailable && <p className="settings-footnote">{t("autoSplit.unavailable")}</p>}
      <label className="settings-row">
        <span className="settings-row-label">{t("autoSplit.enabled")}</span>
        <input
          className="auto-split-switch"
          type="checkbox"
          role="switch"
          checked={enabled}
          aria-checked={enabled}
          onChange={(event) => onEnabledChange(event.target.checked)}
        />
      </label>
      <div className="settings-row">
        <span className="settings-row-label">{lastFailure ? t("autoSplit.lastCheckFailed") : t("autoSplit.lastCheck")}</span>
        <span>{checkedLabel}</span>
      </div>
      {lastFailure && <p className="settings-footnote" role="status">{t(`autoSplit.failure.${lastFailure.code}`)}</p>}
      <div className="settings-row">
        <button type="button" onClick={onCheckNow} disabled={checkDisabled || !yahooAvailable || !enabled}>
          {t("autoSplit.checkNow")}
        </button>
      </div>
      {unmappedCount > 0 && (
        <p className="settings-footnote">
          {t(unmappedCount === 1 ? "autoSplit.unmappedOne" : "autoSplit.unmapped", { count: unmappedCount })}
        </p>
      )}
      <div className="settings-body">
        <h4>{t("autoSplit.ignoredHeading")}</h4>
        {ignored.length === 0 ? (
          <p className="settings-footnote">{t("autoSplit.ignoredEmpty")}</p>
        ) : (
          <ul className="auto-split-ignored">
            {ignored.map((item) => (
              <li key={`${item.symbol}-${item.date}`}>
                <span>{t("autoSplit.ignoredItem", { symbol: item.symbol, date: item.date })}</span>
                <button type="button" onClick={() => onRestore(item.symbol, item.date)}>{t("autoSplit.restore")}</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
