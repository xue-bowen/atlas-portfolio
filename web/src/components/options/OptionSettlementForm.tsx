import { useState, type FormEvent } from "react";
import { calculateBalances } from "../../domain/calculateBalances";
import type {
  LedgerEvent,
  OptionAssignment,
  OptionExercise,
  OptionExpiration,
} from "../../domain/ledger";
import { validateLedgerTimeline } from "../../domain/validateLedgerTimeline";
import { SETTLEMENT_GRACE_DAYS } from "../../domain/options/optionAccounting";
import { occSymbol } from "../../domain/options/optionContract";
import { useI18n } from "../../i18n/useI18n";
import { contractText, errorText, signedUsd } from "./optionText";

type SettlementEvent = OptionExpiration | OptionExercise | OptionAssignment;
type SettlementKind = SettlementEvent["type"];
const ACCOUNT_ID = "personal-main";

interface Props {
  ledger: LedgerEvent[];
  onSave: (event: SettlementEvent) => Promise<boolean>;
  /** Pre-selects a contract, e.g. from the open-options table. */
  initialContractKey?: string;
}

export function OptionSettlementForm({ ledger, onSave, initialContractKey = "" }: Props) {
  const i18n = useI18n();
  const { t, fmt } = i18n;
  const current = calculateBalances(ledger);
  const [contractKey, setContractKey] = useState(initialContractKey);
  const [kind, setKind] = useState<SettlementKind>("OPTION_EXPIRATION");
  const [date, setDate] = useState(
    () => current.optionPositions.find((position) => position.key === initialContractKey)?.contract.expiry ?? "",
  );
  const [contracts, setContracts] = useState(
    () => String(current.optionPositions.find((position) => position.key === initialContractKey)?.contracts ?? ""),
  );
  const [fee, setFee] = useState("0");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const position = current.optionPositions.find((candidate) => candidate.key === contractKey);
  const choose = (key: string) => {
    setContractKey(key);
    const next = current.optionPositions.find((candidate) => candidate.key === key);
    if (!next) return;
    setDate(next.contract.expiry);
    setContracts(String(next.contracts));
    if (kind !== "OPTION_EXPIRATION") setKind(next.side === "LONG" ? "OPTION_EXERCISE" : "OPTION_ASSIGNMENT");
  };
  const kinds: SettlementKind[] = position
    ? ["OPTION_EXPIRATION", position.side === "LONG" ? "OPTION_EXERCISE" : "OPTION_ASSIGNMENT"]
    : ["OPTION_EXPIRATION"];
  const effectiveKind = kinds.includes(kind) ? kind : "OPTION_EXPIRATION";

  let event: SettlementEvent | undefined;
  if (position) {
    const base = {
      id: "option-settlement-preview",
      accountId: ACCOUNT_ID,
      occurredAt: date,
      ...position.contract,
      contracts: contracts.trim() === "" ? Number.NaN : Number(contracts),
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    const feeUsd = fee.trim() === "" ? Number.NaN : Number(fee);
    event =
      effectiveKind === "OPTION_EXPIRATION"
        ? { ...base, type: "OPTION_EXPIRATION" }
        : { ...base, type: effectiveKind, feeUsd };
  }

  let projected: ReturnType<typeof calculateBalances> | undefined;
  let error = "";
  if (event && date && contracts) {
    try {
      projected = calculateBalances(validateLedgerTimeline([...ledger, event]));
    } catch (cause) {
      error = errorText(i18n, cause, t("options.form.invalid"));
    }
  }
  const symbol = position?.contract.underlying ?? "";
  const stockBefore = current.positions.find((stock) => stock.symbol === symbol);
  const stockAfter = projected?.positions.find((stock) => stock.symbol === symbol);

  async function submit(submitEvent: FormEvent<HTMLFormElement>) {
    submitEvent.preventDefault();
    if (!event || !projected || error || saving) return;
    setSaving(true);
    setSaveError("");
    try {
      if (await onSave({ ...event, id: `option-${crypto.randomUUID()}` })) {
        setContractKey("");
        setNote("");
      } else {
        setSaveError(t("options.form.notSaved"));
      }
    } catch (cause) {
      setSaveError(errorText(i18n, cause, t("options.form.couldNotSave")));
    } finally {
      setSaving(false);
    }
  }

  const kindLabel: Record<SettlementKind, string> = {
    OPTION_EXPIRATION: t("options.settlementForm.kindExpiration"),
    OPTION_EXERCISE: t("options.settlementForm.kindExercise"),
    OPTION_ASSIGNMENT: t("options.settlementForm.kindAssignment"),
  };
  const kindHint: Record<SettlementKind, string> = {
    OPTION_EXPIRATION: t("options.settlementForm.kindExpirationHint"),
    OPTION_EXERCISE: t("options.settlementForm.kindExerciseHint"),
    OPTION_ASSIGNMENT: t("options.settlementForm.kindAssignmentHint"),
  };

  return (
    <form className="unified-transaction-form option-form" aria-label={t("options.settlementForm.title")} onSubmit={submit}>
      <div className="transaction-flow-heading">
        <span>{t("options.form.step")}</span>
        <h3>{t("options.settlementForm.title")}</h3>
      </div>
      <p>{t("options.settlementForm.intro")}</p>
      <fieldset>
        <legend>{t("options.form.contract")}</legend>
        <div className="transaction-form-grid">
          <label>
            {t("options.form.openContract")}
            <select value={contractKey} onChange={(e) => choose(e.target.value)} required>
              <option value="">
                {current.optionPositions.length === 0 ? t("options.form.noOpenContracts") : t("options.form.chooseOpenContract")}
              </option>
              {current.optionPositions.map((open) => (
                <option key={open.key} value={open.key}>
                  {contractText(i18n, open.contract)} ·{" "}
                  {t("options.preview.positionValue", { side: t(`options.side.${open.side}`), contracts: open.contracts })}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="option-right-toggle">
            <legend>{t("options.settlementForm.kind")}</legend>
            {kinds.map((value) => (
              <label key={value}>
                <input
                  type="radio"
                  name="option-settlement-kind"
                  value={value}
                  checked={effectiveKind === value}
                  onChange={() => setKind(value)}
                />
                {kindLabel[value]}
              </label>
            ))}
            <small>{kindHint[effectiveKind]}</small>
          </fieldset>
        </div>
      </fieldset>
      <fieldset>
        <legend>{t("options.form.basics")}</legend>
        <div className="transaction-form-grid">
          <label>
            {t("options.settlementForm.date")}
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            <small>{t("options.settlementForm.dateHint", { days: SETTLEMENT_GRACE_DAYS })}</small>
          </label>
          <label>
            {t("options.form.contracts")}
            <input type="number" min="1" step="1" inputMode="numeric" value={contracts} onChange={(e) => setContracts(e.target.value)} required />
          </label>
        </div>
      </fieldset>
      <details className="transaction-advanced">
        <summary>{t("form.costsAndNotes")}</summary>
        <div className="transaction-form-grid">
          {effectiveKind !== "OPTION_EXPIRATION" && (
            <label>
              {t("options.settlementForm.fee")}
              <input type="number" min="0" step="0.01" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} required />
            </label>
          )}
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
        ) : !projected || !position ? (
          <p>{t("options.form.complete")}</p>
        ) : (
          <>
            <p>
              {contractText(i18n, position.contract)} · {t("options.preview.occ")} <code>{occSymbol(position.contract)}</code>{" · "}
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
              {effectiveKind === "OPTION_EXPIRATION" ? (
                <div>
                  <dt>{t("options.preview.realized")}</dt>
                  <dd>{signedUsd(i18n, projected.realizedOptionPnlUsd - current.realizedOptionPnlUsd)}</dd>
                </div>
              ) : (
                <>
                  <div>
                    <dt>{t("options.preview.shares", { symbol })}</dt>
                    <dd>
                      {fmt.number(stockBefore?.quantity ?? 0)} → {fmt.number(stockAfter?.quantity ?? 0)}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("options.preview.shareCost", { symbol })}</dt>
                    <dd>
                      {fmt.money(stockBefore?.costUsd ?? 0, "USD")} → {fmt.money(stockAfter?.costUsd ?? 0, "USD")}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("options.preview.realizedTotal")}</dt>
                    <dd>{signedUsd(i18n, projected.realizedPnlUsd - current.realizedPnlUsd)}</dd>
                  </div>
                </>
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
