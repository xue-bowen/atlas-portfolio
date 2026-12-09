import type { ReactNode } from "react";
import { createElement, Fragment } from "react";
import type { Locale } from "./locales";
import { dictionaries, type MessageKey, type Messages } from "./messages";

/** A parameter is plain text, a number, or another reference (e.g. an event-type label inside a sentence). */
export type MessageParam = string | number | MessageRef;
export type MessageParams = Readonly<Record<string, MessageParam>>;

/**
 * A language-neutral reference to a message. Domain and data code return
 * these (never translated text), and the UI turns them into text with `tRef`.
 */
export interface MessageRef {
  readonly key: MessageKey;
  readonly params?: MessageParams;
}

export function messageRef(key: MessageKey, params?: MessageParams): MessageRef {
  return params ? { key, params } : { key };
}

function lookup(messages: Messages, key: string): string | undefined {
  let node: unknown = messages;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : undefined;
}

const PLACEHOLDER = /\{(\w+)\}/g;

/** Replaces `{name}` with params; an unknown placeholder is left visible rather than dropped. */
export function interpolate(
  template: string,
  params: MessageParams | undefined,
  render: (ref: MessageRef) => string,
): string {
  if (!params) return template;
  return template.replace(PLACEHOLDER, (placeholder, name: string) => {
    const value = params[name];
    if (value === undefined) return placeholder;
    return typeof value === "object" ? render(value) : String(value);
  });
}

/** Template for a key in a language; falls back to English, then to the key itself. */
export function messageTemplate(locale: Locale, key: MessageKey): string {
  return lookup(dictionaries[locale], key) ?? lookup(dictionaries.en, key) ?? key;
}

export function translate(locale: Locale, key: MessageKey, params?: MessageParams): string {
  return interpolate(messageTemplate(locale, key), params, (ref) =>
    translate(locale, ref.key, ref.params),
  );
}

export function translateRef(locale: Locale, ref: MessageRef): string {
  return translate(locale, ref.key, ref.params);
}

/**
 * For sentences that contain an element, e.g. a link: the message text is
 * `"Add transactions from {link} to this ledger."` and `nodes.link` is the
 * `<a>`. Placeholders without a node are left as text.
 */
export function translateNodes(
  locale: Locale,
  key: MessageKey,
  nodes: Readonly<Record<string, ReactNode>>,
): ReactNode[] {
  return templateToNodes(messageTemplate(locale, key), nodes);
}

export function templateToNodes(
  template: string,
  nodes: Readonly<Record<string, ReactNode>>,
): ReactNode[] {
  const result: ReactNode[] = [];
  let last = 0;
  let index = 0;
  for (const match of template.matchAll(PLACEHOLDER)) {
    const [placeholder, name] = match;
    const start = match.index ?? 0;
    if (start > last) result.push(template.slice(last, start));
    result.push(
      createElement(
        Fragment,
        { key: `${name}-${index}` },
        name in nodes ? nodes[name] : placeholder,
      ),
    );
    last = start + placeholder.length;
    index += 1;
  }
  if (last < template.length) result.push(template.slice(last));
  return result;
}
