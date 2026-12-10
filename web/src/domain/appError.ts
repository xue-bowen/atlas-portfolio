import type { MessageKey } from "../i18n/messages";
import { messageRef, translate, type MessageParams, type MessageRef } from "../i18n/translate";

/**
 * A user-facing error with a language-neutral message reference. `message`
 * stays English (logs, tests, `toThrow(/…/)`); the UI renders `ref` in the
 * current language. By default the English text comes from the dictionary.
 */
export class AppError extends Error {
  readonly ref: MessageRef;

  constructor(key: MessageKey, params?: MessageParams, englishMessage?: string) {
    const ref = messageRef(key, params);
    super(englishMessage ?? translate("en", key, params));
    this.name = "AppError";
    this.ref = ref;
  }
}
