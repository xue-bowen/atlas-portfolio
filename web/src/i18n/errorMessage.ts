import { AppError } from "../domain/appError";
import { MarketDataProviderError, type MarketDataErrorCode } from "../domain/marketData";
import type { MessageKey } from "./messages";
import { messageRef, type MessageRef } from "./translate";

const PROVIDER_ERROR_KEY: Record<MarketDataErrorCode | "UNKNOWN_ERROR", MessageKey> = {
  NOT_SUPPORTED: "errors.provider.NOT_SUPPORTED",
  AUTHENTICATION_ERROR: "errors.provider.AUTHENTICATION_ERROR",
  RATE_LIMITED: "errors.provider.RATE_LIMITED",
  DAILY_BUDGET_EXCEEDED: "errors.provider.DAILY_BUDGET_EXCEEDED",
  NETWORK_ERROR: "errors.provider.NETWORK_ERROR",
  INVALID_RESPONSE: "errors.provider.INVALID_RESPONSE",
  UNKNOWN_ERROR: "errors.provider.UNKNOWN_ERROR",
};

/** A market-data failure by code. English keeps the provider's own text; Chinese explains the code and keeps it as detail. */
export function providerErrorRef(error: { code: MarketDataErrorCode | "UNKNOWN_ERROR"; message: string }): MessageRef {
  return messageRef(PROVIDER_ERROR_KEY[error.code], { detail: error.message });
}

/** The text of an error for display: coded errors are translated, anything else is shown as is. */
export function errorDetail(error: Error): MessageRef {
  if (error instanceof AppError) return error.ref;
  if (error instanceof MarketDataProviderError) return providerErrorRef(error);
  return messageRef("errors.unknown", { detail: error.message });
}

/**
 * A status message for a failed action: the error's own message when there is
 * one (wrapped in `withDetail` when given), otherwise the `fallback` message.
 */
export function failureRef(error: unknown, fallback: MessageKey, withDetail?: MessageKey): MessageRef {
  if (!(error instanceof Error)) return messageRef(fallback);
  return withDetail ? messageRef(withDetail, { detail: errorDetail(error) }) : errorDetail(error);
}

const PROVIDER_NAME_KEY: Record<string, MessageKey> = {
  "frankfurter-v2": "dataSource.provider.frankfurter",
  "eastmoney-us-eod": "dataSource.provider.eastmoney",
  "yahoo-finance-daily": "dataSource.provider.yahoo",
  "twelve-data-eod": "dataSource.provider.twelveData",
  "cache-only": "dataSource.provider.cacheOnly",
  "automatic-daily-quotes": "dataSource.provider.automatic",
};

/** Display name for a market-data provider id; unknown ids (e.g. older cache records) show as is. */
export function providerNameRef(providerId: string): MessageRef {
  const key = Object.hasOwn(PROVIDER_NAME_KEY, providerId) ? PROVIDER_NAME_KEY[providerId] : undefined;
  return key ? messageRef(key) : messageRef("dataSource.named", { name: providerId });
}
