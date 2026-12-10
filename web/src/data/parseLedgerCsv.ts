import { AppError } from "../domain/appError";

import { parsePortfolioBackup } from "./ledgerStorage";
import type { LedgerEvent } from "../domain/ledger";
import { parseCsvRows } from "./parseCsvRows";

const columns = new Set([
  "id", "occurredAt", "accountId", "type", "amountCny", "amountUsd",
  "symbol", "quantity", "priceUsd", "feeUsd", "grossAmountUsd",
  "withholdingTaxUsd", "currency", "amount", "category", "source", "note", "newShares", "oldShares",
]);
const requiredColumns = ["id", "occurredAt", "accountId", "type"];
const numericColumns = new Set([
  "amountCny", "amountUsd", "quantity", "priceUsd", "feeUsd",
  "grossAmountUsd", "withholdingTaxUsd", "amount", "newShares", "oldShares",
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
    return event;
  });

  return parsePortfolioBackup(JSON.stringify(events)).ledger;
}
