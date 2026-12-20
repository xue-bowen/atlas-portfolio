import { useState, type FormEvent } from "react";
import { calculateBalances } from "../domain/calculateBalances";
import { addStockSplitEvent } from "../domain/addStockSplitEvent";
import type { LedgerEvent, StockSplit } from "../domain/ledger";
import { failureRef } from "../i18n/errorMessage";
import { formatShareQuantity } from "../i18n/format";
import { messageRef, type MessageRef } from "../i18n/translate";
import { useI18n } from "../i18n/useI18n";

const usd = (value: number) => new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD",
}).format(value);

interface Props {
  ledger: LedgerEvent[];
  initialDate: string;
  onSave: (event: StockSplit) => Promise<boolean>;
}

export function StockSplitForm({ ledger, initialDate, onSave }: Props) {
  const { t, tRef } = useI18n();
  const [date, setDate] = useState(initialDate);
  const [symbol, setSymbol] = useState("");
  const [newShares, setNewShares] = useState("");
  const [oldShares, setOldShares] = useState("1");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<MessageRef | null>(null);
  const current = calculateBalances(ledger);
  const event: StockSplit = {
    id: "split-preview", accountId: "personal-main", type: "STOCK_SPLIT",
    occurredAt: date, symbol: symbol.trim().toUpperCase(),
    newShares: Number(newShares), oldShares: Number(oldShares), note: note.trim() || undefined,
  };
  let projected: ReturnType<typeof calculateBalances> | undefined;
  let error: MessageRef | undefined;
  if (date && event.symbol && newShares && oldShares) {
    try {
      projected = calculateBalances(addStockSplitEvent(ledger, event));
    } catch (cause) {
      error = failureRef(cause, "split.invalid");
    }
  }
  const before = current.positions.find((position) => position.symbol === event.symbol);
  const after = projected?.positions.find((position) => position.symbol === event.symbol);

  async function submit(submitEvent: FormEvent<HTMLFormElement>) {
    submitEvent.preventDefault();
    if (!projected || error || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      if (await onSave({ ...event, id: `split-${crypto.randomUUID()}` })) {
        setNewShares("");
        setNote("");
      } else {
        setSaveError(messageRef("split.notSaved"));
      }
    } catch (cause) {
      setSaveError(failureRef(cause, "split.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="unified-transaction-form" aria-label={t("split.aria")} onSubmit={submit}>
      <div className="transaction-flow-heading"><span>{t("form.step2")}</span><h3>{t("split.heading")}</h3></div>
      <p>
        {t("split.intro")}
      </p>
      <p>
        {t("split.rules")}
      </p>
      <fieldset>
        <legend>{t("form.basicInfo")}</legend>
        <div className="transaction-form-grid">
          <label>{t("split.effectiveDate")}<input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
          <label>{t("common.account")}<input value="personal-main" readOnly /></label>
          <label>{t("common.symbol")}<input value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder={t("form.example", { value: "NVDA" })} required /></label>
        </div>
      </fieldset>
      <fieldset>
        <legend>{t("split.ratio")}</legend>
        <div className="transaction-form-grid">
          <label>{t("split.newShares")}<input type="number" value={newShares} min="1" step="1" onChange={(e) => setNewShares(e.target.value)} required /></label>
          <label>{t("split.oldShares")}<input type="number" value={oldShares} min="1" step="1" onChange={(e) => setOldShares(e.target.value)} required /></label>
        </div>
      </fieldset>
      <details className="transaction-advanced">
        <summary>{t("form.notes")}</summary>
        <div className="transaction-form-grid">
          <label>{t("form.noteOptional")}<textarea value={note} onChange={(e) => setNote(e.target.value)} /></label>
        </div>
      </details>
      <section className="transaction-impact-preview" aria-label={t("split.previewAria")}>
        <h3>{t("form.step3Recalculated")}</h3>
        {error ? <p role="alert">{tRef(error)}</p> : !projected ? <p>{t("split.incomplete")}</p> : (
          <>
            <p>{t("split.summary", { symbol: event.symbol, newShares: event.newShares, oldShares: event.oldShares })}</p>
            <dl>
              <div><dt>{t("common.shares")}</dt><dd>{formatShareQuantity(before?.quantity ?? 0)} → {formatShareQuantity(after?.quantity ?? 0)}</dd></div>
              <div><dt>{t("split.remainingCost")}</dt><dd>{usd(before?.costUsd ?? 0)} → {usd(after?.costUsd ?? 0)}</dd></div>
              <div><dt>{t("common.averageCost")}</dt><dd>{before ? usd(before.costUsd / before.quantity) : "—"} → {after ? usd(after.costUsd / after.quantity) : "—"}</dd></div>
              <div><dt>{t("common.usdCash")}</dt><dd>{usd(current.usdCash)} → {usd(projected.usdCash)}</dd></div>
              <div><dt>{t("common.realizedPnl")}</dt><dd>{usd(current.realizedPnlUsd)} → {usd(projected.realizedPnlUsd)}</dd></div>
            </dl>
          </>
        )}
      </section>
      {saveError && <p role="alert">{tRef(saveError)}</p>}
      <button type="submit" disabled={!projected || Boolean(error) || saving}>{saving ? t("form.saving") : t("split.save")}</button>
    </form>
  );
}
