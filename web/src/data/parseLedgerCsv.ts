import { AppError } from "../domain/appError";

import { parsePortfolioBackup } from "./ledgerStorage";
import type { LedgerEvent } from "../domain/ledger";
import { parseCsvRows } from "./parseCsvRows";
import { isOptionEventType } from "../domain/ledger";
import { DEFAULT_OPTION_MULTIPLIER, occRoot, parseOccSymbol } from "../domain/options/optionContract";
import { OptionLedgerError } from "../domain/options/optionErrors";

const columns = new Set([
  "id", "occurredAt", "accountId", "type", "amountCny", "amountUsd",
  "symbol", "quantity", "priceUsd", "feeUsd", "grossAmountUsd",
  "withholdingTaxUsd", "currency", "amount", "category", "source", "note", "newShares", "oldShares",
  // Options
  "action", "underlying", "expiry", "strike", "right", "multiplier", "contracts", "premiumUsd", "occSymbol",
]);
const requiredColumns = ["id", "occurredAt", "accountId", "type"];
const numericColumns = new Set([
  "amountCny", "amountUsd", "quantity", "priceUsd", "feeUsd",
  "grossAmountUsd", "withholdingTaxUsd", "amount", "newShares", "oldShares",
  "strike", "multiplier", "contracts", "premiumUsd",
]);

export function parseLedgerCsv(source: string): LedgerEvent[] {
  const rows = parseCsvRows(source);
  const headers = rows.shift()?.map((header) => header.trim());
  if (!headers || rows.length === 0) {
    throw new AppError("errors.csv.empty");
  }
  if (new Set(headers).size !== headers.length || headers.some((header) => !columns.has(header))) {
    throw new AppError("errors.csv.badColumns");
  }
  if (requiredColumns.some((column) => !headers.includes(column))) {
    throw new AppError("errors.csv.missingColumns");
  }

  const events = rows.map((values, index) => {
    if (values.length !== headers.length) {
      throw new AppError("errors.csv.fieldCount", { row: index + 2, count: values.length, expected: headers.length });
    }
    const event: Record<string, unknown> = {};
    headers.forEach((header, columnIndex) => {
      const value = values[columnIndex];
      if (value.trim() === "") return;
      if (numericColumns.has(header)) {
        const number = Number(value.trim());
        if (!Number.isFinite(number)) {
          throw new AppError("errors.csv.invalidValue", { row: index + 2, column: header });
        }
        event[header] = number;
      } else {
        event[header] = value;
      }
    });
    return isOptionEventType(event.type) ? normalizeOptionRow(event, index + 2) : event;
  });

  return parsePortfolioBackup(JSON.stringify(events)).ledger;
}

/**
 * Option rows identify the contract by `occSymbol` or by `underlying`,
 * `expiry`, `strike` and `right` (both may be given if they agree).
 * `multiplier` defaults to 100; `right` accepts CALL/PUT or C/P.
 */
function normalizeOptionRow(row: Record<string, unknown>, rowNumber: number): Record<string, unknown> {
  const event = { ...row };
  if (typeof event.right === "string") {
    const right = event.right.trim().toUpperCase();
    event.right = right === "C" ? "CALL" : right === "P" ? "PUT" : right;
  }
  if (typeof event.underlying === "string") event.underlying = event.underlying.trim().toUpperCase();
  if (typeof event.action === "string") event.action = event.action.trim().toUpperCase();
  if (typeof event.expiry === "string") event.expiry = event.expiry.trim();

  if (typeof event.occSymbol === "string") {
    const parsed = parseOccSymbol(event.occSymbol);
    if (!parsed) throw new OptionLedgerError("options.csv.invalidOcc", { row: rowNumber });
    const underlying = typeof event.underlying === "string" ? event.underlying : parsed.root;
    const conflicts =
      occRoot(underlying) !== parsed.root ||
      (event.expiry !== undefined && event.expiry !== parsed.expiry) ||
      (event.strike !== undefined && Math.round(Number(event.strike) * 1000) !== Math.round(parsed.strike * 1000)) ||
      (event.right !== undefined && event.right !== parsed.right);
    if (conflicts) throw new OptionLedgerError("options.csv.conflict", { row: rowNumber });
    event.underlying = underlying;
    event.expiry = parsed.expiry;
    event.strike = parsed.strike;
    event.right = parsed.right;
    delete event.occSymbol;
  }
  if (event.underlying === undefined || event.expiry === undefined || event.strike === undefined || event.right === undefined) {
    throw new OptionLedgerError("options.csv.missingContract", { row: rowNumber });
  }
  event.multiplier ??= DEFAULT_OPTION_MULTIPLIER;
  if (event.type === "OPTION_EXPIRATION") delete event.feeUsd;
  return event;
}
