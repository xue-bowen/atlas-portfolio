import { useState, type FormEvent } from "react";
import {
  EXPIRING_SOON_DAYS,
  type OptionPositionValuation,
  type OptionsValuation,
} from "../../domain/options/calculateOptionsValuation";
import { isCalendarDate } from "../../domain/marketData";
import { intrinsicValuePerShare } from "../../domain/options/optionContract";
import type { OptionMark } from "../../domain/options/optionMarks";
import { useI18n } from "../../i18n/useI18n";
import { signedClassName, signedTone } from "../signedAmount";
import { contractText, coverageText, errorText, markSourceText, signedUsd } from "./optionText";

interface Props {
  valuation: OptionsValuation;
  /** Valuation date: default date for new marks. */
  valuationDate: string;
  marks: readonly OptionMark[];
  marksError?: string;
  onSaveMark: (mark: OptionMark) => Promise<void>;
  onDeleteMark: (mark: OptionMark) => Promise<void>;
}

/** Open option contracts: long values are assets, short values are liabilities. */
export function OptionPositionsPanel({ valuation, valuationDate, marks, marksError, onSaveMark, onDeleteMark }: Props) {
  const i18n = useI18n();
  const { t, fmt } = i18n;
  const [markKey, setMarkKey] = useState<string | null>(null);
  if (valuation.positions.length === 0) return null;
  const markPosition = valuation.positions.find((position) => position.key === markKey);
  const usd = (value: number | undefined) => (value === undefined ? t("options.table.unavailable") : fmt.money(value, "USD"));

  return (
    <section className="holdings-valuation-panel option-positions-panel" aria-labelledby="option-positions-heading">
      <div>
        <h2 id="option-positions-heading">{t("options.table.heading")}</h2>
        <details className="disclosure">
          <summary>{t("disclosure.options")}</summary>
          <p>{t("options.table.intro")}</p>
          <p className="option-mark-help">{t("options.markHelp")}</p>
        </details>
      </div>

      <dl className="holdings-valuation-summary option-summary">
        <div>
          <dt>{t("options.table.netValue")}</dt>
          <dd>{usd(valuation.netValueUsd)}</dd>
        </div>
        <div>
          <dt>{t("options.table.longValue")}</dt>
          <dd>{fmt.money(valuation.longValueUsd, "USD")}</dd>
        </div>
        <div>
          <dt>{t("options.table.shortLiability")}</dt>
          <dd className={valuation.shortLiabilityUsd > 0 ? "option-negative" : undefined}>
            {valuation.shortLiabilityUsd > 0 ? `−${fmt.money(valuation.shortLiabilityUsd, "USD")}` : fmt.money(0, "USD")}
          </dd>
        </div>
        <div>
          <dt>{t("options.table.totalUnrealized")}</dt>
          <dd className={signedClassName(signedTone(valuation.unrealizedPnlUsd, 1e-9))}>{signedUsd(i18n, valuation.unrealizedPnlUsd)}</dd>
        </div>
      </dl>

      {valuation.missingCount > 0 && (
        <p className="portfolio-valuation-warning" role="status">
          {t("options.banner.missingMarks", { count: valuation.missingCount })}
        </p>
      )}
      {valuation.expiredUnresolvedCount > 0 && (
        <p className="portfolio-valuation-warning" role="status">
          {t("options.banner.expiredUnresolved", { count: valuation.expiredUnresolvedCount })}
        </p>
      )}
      {valuation.expiringSoonCount > 0 && (
        <p className="option-notice" role="status">
          {t("options.banner.expiringSoon", { count: valuation.expiringSoonCount, days: EXPIRING_SOON_DAYS })}
        </p>
      )}
      {valuation.estimatedCount > 0 && (
        <p className="option-notice" role="status">
          {t("options.banner.estimated", { count: valuation.estimatedCount })}
        </p>
      )}
      {marksError && (
        <p className="portfolio-valuation-warning" role="alert">
          {t("options.markForm.storageError", { message: marksError })}
        </p>
      )}

      <ul className="option-positions-cards">
        {valuation.positions.map((position) => (
          <OptionCard
            key={position.key}
            position={position}
            markOpen={markKey === position.key}
            onToggleMark={() => setMarkKey(markKey === position.key ? null : position.key)}
          />
        ))}
      </ul>
      <div className="holdings-valuation-table-wrap option-table-wrap">
        <table className="option-positions-table">
          <thead>
            <tr>
              <th scope="col">{t("options.table.contract")}</th>
              <th scope="col">{t("options.table.side")}</th>
              <th scope="col">{t("options.table.contracts")}</th>
              <th scope="col">{t("options.table.averagePremium")}</th>
              <th scope="col">{t("options.table.costOrCredit")}</th>
              <th scope="col">{t("options.table.mark")}</th>
              <th scope="col">{t("options.table.value")}</th>
              <th scope="col">{t("options.table.unrealized")}</th>
              <th scope="col">{t("options.table.underlying")}</th>
              <th scope="col">{t("options.table.daysToExpiry")}</th>
              <th scope="col">{t("options.table.coverage")}</th>
              <th scope="col">{t("options.table.actions")}</th>
            </tr>
          </thead>
          <tbody>
            {valuation.positions.map((position) => (
              <OptionRow
                key={position.key}
                position={position}
                markOpen={markKey === position.key}
                onToggleMark={() => setMarkKey(markKey === position.key ? null : position.key)}
              />
            ))}
          </tbody>
        </table>
      </div>
      {markPosition && (
        <div id="option-mark-editor" className="option-mark-editor">
          <OptionMarkForm
            key={markPosition.key}
            position={markPosition}
            valuationDate={valuationDate}
            marks={marks.filter((mark) => mark.contractKey === markPosition.key)}
            onSaveMark={onSaveMark}
            onDeleteMark={onDeleteMark}
          />
        </div>
      )}
    </section>
  );
}

function OptionCard({
  position,
  markOpen,
  onToggleMark,
}: {
  position: OptionPositionValuation;
  markOpen: boolean;
  onToggleMark: () => void;
}) {
  const i18n = useI18n();
  const { t, fmt } = i18n;
  const dte = position.mark.expiredUnresolved
    ? t("options.table.expiredDays", { days: -position.daysToExpiry })
    : t("options.table.days", { days: position.daysToExpiry });
  const dteClass = position.mark.expiredUnresolved
    ? "option-dte option-dte-expired"
    : position.daysToExpiry <= EXPIRING_SOON_DAYS
      ? "option-dte option-dte-soon"
      : "option-dte";
  const estimated = position.mark.source === "INTRINSIC" || position.mark.raisedToIntrinsic;
  const coverage = coverageText(i18n, position);
  return (
    <li className="option-position-card" data-option-key={position.key}>
      <div className="option-position-card-head">
        <div className="ledger-row-copy">
          <span className="ledger-row-title">{contractText(i18n, position.contract)}</span>
          <span className="ledger-row-sub">
            {t(`options.side.${position.side}`)} · {position.contracts} · {fmt.money(position.averagePremiumUsd, "USD")}
          </span>
        </div>
        <div className="option-position-card-value">
          <span className={position.valueUsd !== undefined && position.valueUsd < 0 ? "ledger-row-amount option-negative" : "ledger-row-amount"}>
            {position.valueUsd === undefined ? t("options.table.unavailable") : signedUsd(i18n, position.valueUsd)}
          </span>
          <span className={position.unrealizedPnlUsd === undefined ? "ledger-row-sub" : `ledger-row-sub ${signedClassName(signedTone(position.unrealizedPnlUsd, 1e-9))}`}>
            {position.unrealizedPnlUsd === undefined ? "—" : signedUsd(i18n, position.unrealizedPnlUsd)}
          </span>
        </div>
      </div>
      <div className="option-chip-row">
        {coverage && <span className={`option-coverage option-coverage-${position.coverage!.toLowerCase()}`}>{coverage}</span>}
        <span className={`option-mark-badge option-mark-${position.mark.source.toLowerCase()}${estimated ? " option-mark-estimated" : ""}`}>
          {position.mark.markUsd === undefined ? t("options.table.unavailable") : fmt.money(position.mark.markUsd, "USD")}
          {" · "}
          {markSourceText(i18n, position.mark)}
        </span>
        <span className={dteClass}>{dte}</span>
      </div>
      <button type="button" className="secondary-button" aria-expanded={markOpen} aria-controls={markOpen ? "option-mark-editor" : undefined} onClick={onToggleMark}>
        {markOpen ? t("options.table.hideMark") : t("options.table.enterMark")}
      </button>
    </li>
  );
}

function OptionRow({
  position,
  markOpen,
  onToggleMark,
}: {
  position: OptionPositionValuation;
  markOpen: boolean;
  onToggleMark: () => void;
}) {
  const i18n = useI18n();
  const { t, fmt } = i18n;
  const dte = position.mark.expiredUnresolved
    ? t("options.table.expiredDays", { days: -position.daysToExpiry })
    : t("options.table.days", { days: position.daysToExpiry });
  const dteClass = position.mark.expiredUnresolved
    ? "option-dte option-dte-expired"
    : position.daysToExpiry <= EXPIRING_SOON_DAYS
      ? "option-dte option-dte-soon"
      : "option-dte";
  const estimated = position.mark.source === "INTRINSIC" || position.mark.raisedToIntrinsic;
  const coverage = coverageText(i18n, position);
  return (
    <>
      <tr data-option-key={position.key}>
        <th scope="row">
          {contractText(i18n, position.contract)}
          <small className="option-occ">{position.occSymbol}</small>
        </th>
        <td>
          <span className={`option-side option-side-${position.side.toLowerCase()}`}>{t(`options.side.${position.side}`)}</span>
        </td>
        <td>{position.contracts}</td>
        <td>{fmt.money(position.averagePremiumUsd, "USD")}</td>
        <td>{fmt.money(position.openAmountUsd, "USD")}</td>
        <td>
          {position.mark.markUsd === undefined ? "—" : fmt.money(position.mark.markUsd, "USD")}
          <small className={`option-mark-badge option-mark-${position.mark.source.toLowerCase()}${estimated ? " option-mark-estimated" : ""}`}>
            {markSourceText(i18n, position.mark)}
          </small>
        </td>
        <td className={position.valueUsd !== undefined && position.valueUsd < 0 ? "option-negative" : undefined}>
          {position.valueUsd === undefined ? t("options.table.unavailable") : signedUsd(i18n, position.valueUsd)}
        </td>
        <td className={position.unrealizedPnlUsd === undefined ? undefined : signedClassName(signedTone(position.unrealizedPnlUsd, 1e-9))}>
          {position.unrealizedPnlUsd === undefined ? "—" : signedUsd(i18n, position.unrealizedPnlUsd)}
        </td>
        <td>
          {position.underlyingPrice === undefined ? (
            <small>{t("options.table.noUnderlyingPrice")}</small>
          ) : (
            <>
              {fmt.money(position.underlyingPrice, "USD")}
              {position.moneyness && <small> {t(`options.moneyness.${position.moneyness}`)}</small>}
            </>
          )}
          <small className="option-breakeven">{t("options.table.breakeven", { price: fmt.money(position.breakevenUsd, "USD") })}</small>
        </td>
        <td>
          <span className={dteClass}>{dte}</span>
        </td>
        <td>{coverage ? <span className={`option-coverage option-coverage-${position.coverage!.toLowerCase()}`}>{coverage}</span> : "—"}</td>
        <td>
          <button type="button" className="secondary-button" aria-expanded={markOpen} aria-controls={markOpen ? "option-mark-editor" : undefined} onClick={onToggleMark}>
            {markOpen ? t("options.table.hideMark") : t("options.table.enterMark")}
          </button>
        </td>
      </tr>
    </>
  );
}

function OptionMarkForm({
  position,
  valuationDate,
  marks,
  onSaveMark,
  onDeleteMark,
}: {
  position: OptionPositionValuation;
  valuationDate: string;
  marks: OptionMark[];
  onSaveMark: (mark: OptionMark) => Promise<void>;
  onDeleteMark: (mark: OptionMark) => Promise<void>;
}) {
  const i18n = useI18n();
  const { t, fmt } = i18n;
  const [date, setDate] = useState(valuationDate > position.contract.expiry ? position.contract.expiry : valuationDate);
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const value = price.trim() === "" ? Number.NaN : Number(price);
  const dateError = date && (!isCalendarDate(date) || date > position.contract.expiry) ? t("options.markForm.invalidDate") : "";
  const priceError = price.trim() !== "" && (!Number.isFinite(value) || value < 0) ? t("options.markForm.invalidPrice") : "";
  const intrinsic =
    position.underlyingPrice === undefined ? undefined : intrinsicValuePerShare(position.contract, position.underlyingPrice);
  const belowIntrinsic = !priceError && intrinsic !== undefined && Number.isFinite(value) && value < intrinsic - 1e-9;
  const canSave = Boolean(date) && price.trim() !== "" && !dateError && !priceError && !busy;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    setBusy(true);
    try {
      await onSaveMark({
        contractKey: position.key,
        date,
        markUsd: value,
        source: "MANUAL",
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      setPrice("");
      setNote("");
      setStatus(t("options.markForm.saved"));
    } catch (cause) {
      setStatus(errorText(i18n, cause, t("options.markForm.storageError", { message: "" })));
    } finally {
      setBusy(false);
    }
  }

  const sorted = [...marks].sort((a, b) => b.date.localeCompare(a.date));
  const title = t("options.markForm.title", { contract: contractText(i18n, position.contract) });
  return (
    <form className="option-mark-form" aria-label={title} onSubmit={submit}>
      <h3>{title}</h3>
      <div className="transaction-form-grid">
        <label>
          {t("options.markForm.date")}
          <input type="date" value={date} max={position.contract.expiry} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label>
          {t("options.markForm.price")}
          <input type="number" min="0" step="0.0001" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required />
          <small>{t("options.markForm.priceHint")}</small>
        </label>
        <label>
          {t("options.markForm.note")}
          <input value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      {(dateError || priceError) && <p role="alert">{dateError || priceError}</p>}
      {belowIntrinsic && <p role="status">{t("options.markForm.belowIntrinsic", { intrinsic: fmt.money(intrinsic!, "USD") })}</p>}
      <button type="submit" disabled={!canSave}>{t("options.markForm.save")}</button>
      {status && <p role="status">{status}</p>}
      <h4>{t("options.markForm.existing")}</h4>
      {sorted.length === 0 ? (
        <p>{t("options.markForm.none")}</p>
      ) : (
        <ul className="option-mark-list">
          {sorted.map((mark) => (
            <li key={`${mark.date}:${mark.source}`}>
              {mark.date} · {fmt.money(mark.markUsd, "USD")}
              {mark.note ? ` · ${mark.note}` : ""}{" "}
              <button type="button" className="secondary-button" onClick={() => void onDeleteMark(mark)}>
                {t("options.markForm.delete")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
