import { AppError } from "../appError";

/**
 * A ledger rule broken by an option event. It is an `AppError`, so the UI
 * renders its `{ key, params }` reference in the current language, while
 * `message` stays English for logs and tests.
 */
export class OptionLedgerError extends AppError {
  override readonly name = "OptionLedgerError";
}

/** The translatable reference of an error, when it has one. */
export function errorMessageRef(error: unknown): AppError["ref"] | undefined {
  return error instanceof AppError ? error.ref : undefined;
}
