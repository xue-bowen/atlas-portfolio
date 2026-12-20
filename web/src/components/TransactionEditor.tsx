import { useState, type FormEvent } from "react";
import { calculateBalances } from "../domain/calculateBalances";
import {
  buildLedgerEdit,
  getLedgerEditFields,
  ledgerEditValues,
  replaceLedgerEvent,
} from "../domain/editLedgerEvent";
import { isOptionEvent, type Fee, type LedgerEvent } from "../domain/ledger";
import { failureRef } from "../i18n/errorMessage";
import { formatShareQuantity } from "../i18n/format";
import { messageRef, type MessageRef } from "../i18n/translate";
import { useI18n } from "../i18n/useI18n";

const money = (value: number, currency = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(value);

interface Props {
  event: LedgerEvent;
  ledger: LedgerEvent[];
  onSave: (replacement: LedgerEvent) => Promise<boolean>;
  onCancel: () => void;
}

export function TransactionEditor({ event, ledger, onSave, onCancel }: Props) {
  const { t, tRef } = useI18n();
  const [values, setValues] = useState(() => ledgerEditValues(event));
  const [saveError, setSaveError] = useState<MessageRef | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const fields = getLedgerEditFields(event);
  const current = calculateBalances(ledger);
  let replacement: LedgerEvent | undefined;
  let projected: ReturnType<typeof calculateBalances> | undefined;
  let error: MessageRef | undefined;
  try {
    replacement = buildLedgerEdit(event, values);
    projected = calculateBalances(replaceLedgerEvent(ledger, replacement));
  } catch (cause) {
    error = failureRef(cause, "editor.invalid");
  }
  const symbols = [
    ...new Set(
      [...current.positions, ...(projected?.positions ?? [])].map(
        (position) => position.symbol,
      ),
    ),
  ];
  const change = (key: string, value: string) => {
    setValues((previous) => ({ ...previous, [key]: value }));
    setSaveError(null);
  };
  async function submit(submitEvent: FormEvent<HTMLFormElement>) {
    submitEvent.preventDefault();
    if (!replacement || !projected || error || isSaving) return;
    setIsSaving(true);
    try {
      if (!await onSave(replacement)) {
        setSaveError(messageRef("editor.notSaved"));
      }
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form
      className="unified-transaction-form transaction-edit-form"
      onSubmit={submit}
      aria-label={t("ledger.edit")}
    >
      <h3>{t("ledger.edit")}</h3>
      <p>
        {t("editor.intro")}
      </p>
      <fieldset>
        <legend>{t("form.basicInfo")}</legend>
        <div className="transaction-form-grid">
          <label>
            {t("common.date")}
            <input
              type="date"
              value={values.occurredAt}
              required
              onChange={(e) => change("occurredAt", e.target.value)}
            />
          </label>
          <label>
            {t("common.account")}
            <input value={event.accountId} readOnly />
          </label>
          <label>
            {t("editor.transactionType")}
            <input value={t(`eventType.${event.type}`)} readOnly />
          </label>
        </div>
      </fieldset>
      <fieldset>
        <legend>{t("editor.details")}</legend>
        {isOptionEvent(event) && <p>{t("options.edit.identityLocked")}</p>}
        <div className="transaction-form-grid">
          {fields.map((field) => (
            <label key={field.key}>
              {t(field.labelKey)}
              {field.kind === "select" ? (
                <select
                  value={values[field.key]}
                  onChange={(e) => change(field.key, e.target.value)}
                >
                  {field.options?.map((option) => (
                    <option key={option} value={option}>
                      {field.key === "category" ? t(`feeCategory.${option as Fee["category"]}`) : option}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={field.kind}
                  value={values[field.key]}
                  required
                  step="any"
                  min={field.kind === "number" ? 0 : undefined}
                  onChange={(e) => change(field.key, e.target.value)}
                />
              )}
            </label>
          ))}
          <label>
            {t("form.noteOptional")}
            <textarea
              value={values.note ?? ""}
              onChange={(e) => change("note", e.target.value)}
            />
          </label>
        </div>
      </fieldset>
      <section
        className="transaction-impact-preview"
        aria-label={t("editor.previewAria")}
        data-testid="edit-impact-preview"
      >
        <h3>{t("editor.impact")}</h3>
        {error ? (
          <p role="alert" className="transaction-impact-warning">
            {tRef(error)}
          </p>
        ) : (
          projected && (
            <>
              <dl>
                <div>
                  <dt>{t("common.cnyCash")}</dt>
                  <dd>
                    {money(current.cnyCash, "CNY")} →{" "}
                    {money(projected.cnyCash, "CNY")}
                  </dd>
                </div>
                <div>
                  <dt>{t("common.hkdCash")}</dt>
                  <dd>
                    {money(current.hkdCash, "HKD")} →{" "}
                    {money(projected.hkdCash, "HKD")}
                  </dd>
                </div>
                <div>
                  <dt>{t("common.usdCash")}</dt>
                  <dd>
                    {money(current.usdCash)} → {money(projected.usdCash)}
                  </dd>
                </div>
                <div>
                  <dt>{t("common.realizedPnl")}</dt>
                  <dd>
                    {money(current.realizedPnlUsd)} →{" "}
                    {money(projected.realizedPnlUsd)}
                  </dd>
                </div>
                <div>
                  <dt>{t("common.totalFees")}</dt>
                  <dd>
                    {money(current.totalFeesUsd)} →{" "}
                    {money(projected.totalFeesUsd)}
                  </dd>
                </div>
              </dl>
              {symbols.map((symbol) => {
                const before = current.positions.find(
                  (position) => position.symbol === symbol,
                );
                const after = projected.positions.find(
                  (position) => position.symbol === symbol,
                );
                return (
                  <div key={symbol} className="edit-position-impact">
                    <h4>{symbol}</h4>
                    <dl>
                      <div>
                        <dt>{t("common.shares")}</dt>
                        <dd>
                          {formatShareQuantity(before?.quantity ?? 0)} → {formatShareQuantity(after?.quantity ?? 0)}
                        </dd>
                      </div>
                      <div>
                        <dt>{t("common.costBasis")}</dt>
                        <dd>
                          {money(before?.costUsd ?? 0)} →{" "}
                          {money(after?.costUsd ?? 0)}
                        </dd>
                      </div>
                      <div>
                        <dt>{t("common.averageCost")}</dt>
                        <dd>
                          {before
                            ? money(before.costUsd / before.quantity)
                            : "—"}{" "}
                          →{" "}
                          {after ? money(after.costUsd / after.quantity) : "—"}
                        </dd>
                      </div>
                    </dl>
                  </div>
                );
              })}
            </>
          )
        )}
      </section>
      {saveError && <p role="alert">{tRef(saveError)}</p>}
      <div className="transaction-edit-actions">
        <button type="submit" disabled={!projected || Boolean(error) || isSaving}>
          {isSaving ? t("form.saving") : t("editor.save")}
        </button>
        <button type="button" onClick={onCancel}>
          {t("editor.cancel")}
        </button>
      </div>
    </form>
  );
}
