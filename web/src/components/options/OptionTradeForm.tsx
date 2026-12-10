import { useState, type FormEvent } from "react";
import { calculateBalances } from "../../domain/calculateBalances";
import type { LedgerEvent, OptionRight, OptionTrade, OptionTradeAction } from "../../domain/ledger";
import { validateLedgerTimeline } from "../../domain/validateLedgerTimeline";
import { calculateOptionsValuation } from "../../domain/options/calculateOptionsValuation";
import {
  DEFAULT_OPTION_MULTIPLIER,
  normalizeOptionContract,
  occSymbol,
  optionContractKey,
} from "../../domain/options/optionContract";
import { useI18n } from "../../i18n/useI18n";
import { contractText, coverageText, errorText, signedUsd } from "./optionText";

const ACTIONS: OptionTradeAction[] = ["BUY_TO_OPEN", "SELL_TO_OPEN", "BUY_TO_CLOSE", "SELL_TO_CLOSE"];
const ACCOUNT_ID = "personal-main";

interface Props {
  ledger: LedgerEvent[];
  initialDate: string;
  onSave: (event: OptionTrade) => Promise<boolean>;
}

function numberOrNaN(value: string): number {
  return value.trim() === "" ? Number.NaN : Number(value);
}

export function OptionTradeForm({ ledger, initialDate, onSave }: Props) {
  const i18n = useI18n();
  const { t, fmt } = i18n;
  const [date, setDate] = useState(initialDate);
  const [action, setAction] = useState<OptionTradeAction>("BUY_TO_OPEN");
  const [openKey, setOpenKey] = useState("");
  const [underlying, setUnderlying] = useState("");
  const [right, setRight] = useState<OptionRight>("CALL");
  const [expiry, setExpiry] = useState("");
  const [strike, setStrike] = useState("");
  const [contracts, setContracts] = useState("1");
  const [premium, setPremium] = useState("");
  const [fee, setFee] = useState("0");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const current = calculateBalances(ledger);
  const selectOpen = (key: string) => {
    setOpenKey(key);
    const open = current.optionPositions.find((position) => position.key === key);
    if (!open) return;
    setUnderlying(open.contract.underlying);
    setRight(open.contract.right);
    setExpiry(open.contract.expiry);
    setStrike(String(open.contract.strike));
    setContracts(String(open.contracts));
    setAction(open.side === "LONG" ? "SELL_TO_CLOSE" : "BUY_TO_CLOSE");
  };
  const selected = current.optionPositions.find((position) => position.key === openKey);
  const contract = normalizeOptionContract({
    underlying,
    expiry,
    strike: numberOrNaN(strike),
    right,
    multiplier: selected?.contract.multiplier ?? DEFAULT_OPTION_MULTIPLIER,
  });
  const event: OptionTrade = {
    id: "option-trade-preview",
    accountId: ACCOUNT_ID,
    type: "OPTION_TRADE",
    occurredAt: date,
    action,
    ...contract,
    contracts: numberOrNaN(contracts),
    premiumUsd: numberOrNaN(premium),
    feeUsd: numberOrNaN(fee),
    ...(note.trim() ? { note: note.trim() } : {}),
  };
  const complete = Boolean(date && underlying.trim() && expiry && strike && contracts && premium && fee !== "");

  let projected: ReturnType<typeof calculateBalances> | undefined;
  let error = "";
  if (complete) {
    try {
      projected = calculateBalances(validateLedgerTimeline([...ledger, event]));
    } catch (cause) {
      error = errorText(i18n, cause, t("options.form.invalid"));
    }
  }

  const key = projected ? optionContractKey(contract) : "";
  const before = current.optionPositions.find((position) => position.key === key);
  const after = projected?.optionPositions.find((position) => position.key === key);
  const positionText = (position: typeof before) =>
    position
      ? t("options.preview.positionValue", { side: t(`options.side.${position.side}`), contracts: position.contracts })
      : t("options.preview.flat");
  const coverage =
    projected && after?.side === "SHORT"
      ? calculateOptionsValuation({
          optionPositions: projected.optionPositions,
          stockPositions: projected.positions,
          usdCash: projected.usdCash,
          date,
          ledger: [],
          marks: [],
          securityMappings: [],
          securityQuotes: [],
        }).positions.find((position) => position.key === key)
      : undefined;

  async function submit(submitEvent: FormEvent<HTMLFormElement>) {
    submitEvent.preventDefault();
    if (!projected || error || saving) return;
    setSaving(true);
    setSaveError("");
    try {
      if (await onSave({ ...event, id: `option-${crypto.randomUUID()}` })) {
        setPremium("");
        setNote("");
        setOpenKey("");
      } else {
        setSaveError(t("options.form.notSaved"));
      }
    } catch (cause) {
      setSaveError(errorText(i18n, cause, t("options.form.couldNotSave")));
    } finally {
      setSaving(false);
    }
  }

  const closing = action === "BUY_TO_CLOSE" || action === "SELL_TO_CLOSE";

  return (
    <form className="unified-transaction-form option-form" aria-label={t("options.tradeForm.title")} onSubmit={submit}>
      <div className="transaction-flow-heading">
        <span>{t("options.form.step")}</span>
        <h3>{t("options.tradeForm.title")}</h3>
      </div>
      <p>{t("options.tradeForm.intro")}</p>

      <fieldset>
        <legend>{t("options.form.order")}</legend>
        <div className="transaction-form-grid">
          <label>
            {t("options.form.date")}
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label>
            {t("options.form.action")}
            <select value={action} onChange={(e) => setAction(e.target.value as OptionTradeAction)}>
              {ACTIONS.map((value) => (
                <option key={value} value={value}>
                  {t(`options.action.${value}`)}
                </option>
              ))}
            </select>
            <small>{t(`options.actionHint.${action}`)}</small>
          </label>
          <label>
            {t("options.form.openContract")}
            <select value={openKey} onChange={(e) => selectOpen(e.target.value)}>
              <option value="">
                {current.optionPositions.length === 0 ? t("options.form.noOpenContracts") : t("options.form.newContract")}
              </option>
              {current.optionPositions.map((position) => (
                <option key={position.key} value={position.key}>
                  {contractText(i18n, position.contract)} · {positionText(position)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>{t("options.form.contract")}</legend>
        <div className="transaction-form-grid">
          <label>
            {t("options.form.underlying")}
            <input
              value={underlying}
              onChange={(e) => {
                setUnderlying(e.target.value);
                setOpenKey("");
              }}
              placeholder={t("options.form.underlyingPlaceholder")}
              readOnly={Boolean(selected)}
              required
            />
          </label>
          <fieldset className="option-right-toggle">
            <legend>{t("options.form.right")}</legend>
            {(["CALL", "PUT"] as const).map((value) => (
              <label key={value}>
                <input
                  type="radio"
                  name="option-right"
                  value={value}
                  checked={right === value}
                  disabled={Boolean(selected)}
                  onChange={() => setRight(value)}
                />
                {t(`options.right.${value}`)}
              </label>
            ))}
          </fieldset>
          <label>
            {t("options.form.expiry")}
            <input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} readOnly={Boolean(selected)} required />
          </label>
          <label>
            {t("options.form.strike")}
            <input type="number" min="0" step="0.001" inputMode="decimal" value={strike} onChange={(e) => setStrike(e.target.value)} readOnly={Boolean(selected)} required />
          </label>
          <label>
            {t("options.form.multiplier")}
            <input value={contract.multiplier} readOnly />
            <small>{t("options.form.multiplierHint")}</small>
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>{t("options.form.basics")}</legend>
        <div className="transaction-form-grid">
          <label>
            {t("options.form.contracts")}
            <input type="number" min="1" step="1" inputMode="numeric" value={contracts} onChange={(e) => setContracts(e.target.value)} required />
          </label>
          <label>
            {t("options.form.premium")}
            <input type="number" min="0" step="0.0001" inputMode="decimal" value={premium} onChange={(e) => setPremium(e.target.value)} required />
            <small>{t("options.form.premiumHint")}</small>
          </label>
          <label>
            {t("options.form.account")}
            <input value={ACCOUNT_ID} readOnly />
          </label>
        </div>
      </fieldset>
      <details className="transaction-advanced">
        <summary>{t("form.costsAndNotes")}</summary>
        <div className="transaction-form-grid">
          <label>
            {t("options.form.fee")}
            <input type="number" min="0" step="0.01" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} required />
          </label>
          <label>
            {t("options.form.note")}
            <textarea value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
      </details>

      <section className="transaction-impact-preview" aria-label={t("options.form.previewStep")}>
        <h3>{t("options.form.previewStep")}</h3>
        {error ? (
          <p role="alert">{error}</p>
        ) : !projected ? (
          <p>{t("options.form.complete")}</p>
        ) : (
          <>
            <p>
              {contractText(i18n, contract)} · {t("options.preview.occ")} <code>{occSymbol(contract)}</code>{" · "}
              {t("options.preview.includesLater")}
            </p>
            <dl>
              <div>
                <dt>{t("options.preview.cashChange")}</dt>
                <dd>{signedUsd(i18n, projected.usdCash - current.usdCash)}</dd>
              </div>
              <div>
                <dt>{t("options.preview.cash")}</dt>
                <dd>
                  {fmt.money(current.usdCash, "USD")} → {fmt.money(projected.usdCash, "USD")}
                </dd>
              </div>
              <div>
                <dt>{t("options.preview.position")}</dt>
                <dd>
                  {positionText(before)} → {positionText(after)}
                </dd>
              </div>
              {closing && (
                <div>
                  <dt>{t("options.preview.realized")}</dt>
                  <dd>{signedUsd(i18n, projected.realizedOptionPnlUsd - current.realizedOptionPnlUsd)}</dd>
                </div>
              )}
              {coverage && (
                <div>
                  <dt>{t("options.preview.coverage")}</dt>
                  <dd>{coverageText(i18n, coverage)}</dd>
                </div>
              )}
            </dl>
          </>
        )}
      </section>
      {saveError && <p role="alert">{saveError}</p>}
      <button type="submit" disabled={!projected || Boolean(error) || saving}>
        {saving ? t("options.form.saving") : t("options.form.save")}
      </button>
    </form>
  );
}
