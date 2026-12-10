import type { MessageKey } from "./messages";
import { messageRef, type MessageRef } from "./translate";

/** The text of an error for display inside another message. */
export function errorDetail(error: Error): MessageRef {
  return messageRef("errors.raw", { detail: error.message });
}

/**
 * A status message for a failed action: the error's own message when there is
 * one (wrapped in `withDetail` when given), otherwise the `fallback` message.
 */
export function failureRef(error: unknown, fallback: MessageKey, withDetail?: MessageKey): MessageRef {
  if (!(error instanceof Error)) return messageRef(fallback);
  return withDetail ? messageRef(withDetail, { detail: errorDetail(error) }) : errorDetail(error);
}
