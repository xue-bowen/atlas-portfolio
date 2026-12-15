import { useState, type ReactNode } from "react";
import type { LedgerEvent } from "../domain/ledger";
import { INTL_LOCALE, type Locale } from "../i18n/locales";
import type { MessageKey } from "../i18n/messages";
import { useI18n } from "../i18n/useI18n";
import { ledgerIconForType, ledgerRowAmount } from "./describeEvent";
import { MonthFilter, PagedListFooter } from "./PagedListControls";
import {
  DEFAULT_PAGE_SIZE,
  monthOptions,
  newestFirst,
  nextRequestedCount,
  visibleRowCount,
} from "./pagedWindow";

interface LedgerEventListProps {
  /** Chronological ledger; display order is newest first. */
  events: readonly LedgerEvent[];
  describe: (event: LedgerEvent) => ReactNode;
  /** Personal ledgers can select an event for detail/editing. */
  selectable: boolean;
  selectedEventId: string | null;
  onSelect: (eventId: string) => void;
  pageSize?: number;
}

function monthHeading(month: string, locale: Locale): string {
  const [year, mon] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    month: "long",
    year: "numeric",
  }).format(new Date(year, mon - 1, 1));
}

function eventTitle(event: LedgerEvent, t: (key: MessageKey) => string): string {
  const label = t(`eventType.${event.type}`);
  if (
    event.type === "BUY" ||
    event.type === "SELL" ||
    event.type === "DIVIDEND" ||
    event.type === "STOCK_SPLIT" ||
    event.type === "IN_KIND_CONTRIBUTION"
  ) {
    return `${label} · ${event.symbol}`;
  }
  if (
    event.type === "OPTION_TRADE" ||
    event.type === "OPTION_EXPIRATION" ||
    event.type === "OPTION_EXERCISE" ||
    event.type === "OPTION_ASSIGNMENT"
  ) {
    return `${label} · ${event.underlying}`;
  }
  return label;
}

export function LedgerEventList({
  events,
  describe,
  selectable,
  selectedEventId,
  onSelect,
  pageSize = DEFAULT_PAGE_SIZE,
}: LedgerEventListProps) {
  const { t, locale } = useI18n();
  const [month, setMonth] = useState("");
  const [requested, setRequested] = useState(pageSize);
  const filtered = newestFirst(events).filter(
    (event) => !month || event.occurredAt.startsWith(month),
  );
  const selectedIndex = selectedEventId
    ? filtered.findIndex((event) => event.id === selectedEventId)
    : -1;
  const shown = visibleRowCount(filtered.length, requested, pageSize, selectedIndex);
  const groups: { month: string; events: LedgerEvent[] }[] = [];
  for (const event of filtered.slice(0, shown)) {
    const key = event.occurredAt.slice(0, 7);
    const last = groups.at(-1);
    if (last && last.month === key) last.events.push(event);
    else groups.push({ month: key, events: [event] });
  }

  return (
    <>
      <MonthFilter
        id="ledger-month"
        value={month}
        options={monthOptions(events, (event) => event.occurredAt)}
        onChange={(next) => {
          setMonth(next);
          setRequested(pageSize);
        }}
      />
      <div className="ledger-groups">
        {groups.map((group) => (
          <section key={group.month} className="ledger-month" aria-label={monthHeading(group.month, locale)}>
            <h3 className="ledger-month-heading">{monthHeading(group.month, locale)}</h3>
            <ul className="ledger-list">
              {group.events.map((event) => {
                const amount = ledgerRowAmount(event);
                const body = (
                  <>
                    <span className="row-icon" data-icon={ledgerIconForType(event.type)} aria-hidden="true" />
                    <span className="ledger-row-copy">
                      <span className="ledger-row-title">
                        {eventTitle(event, t)}
                        {event.type === "STOCK_SPLIT" && event.id.startsWith("auto-split-") && (
                          <span className="auto-split-badge">{t("autoSplit.badge")}</span>
                        )}
                      </span>
                      <span className="ledger-row-sub">
                        <span className="ledger-row-date">{event.occurredAt}</span>
                        {describe(event)}
                      </span>
                    </span>
                    {amount && (
                      <span className={`ledger-row-amount ledger-row-amount-${amount.tone}`}>{amount.text}</span>
                    )}
                  </>
                );
                return (
                  <li key={event.id}>
                    {selectable ? (
                      <button
                        type="button"
                        className="ledger-event-button ledger-row"
                        aria-pressed={selectedEventId === event.id}
                        onClick={() => onSelect(event.id)}
                      >
                        {body}
                      </button>
                    ) : (
                      <div className="ledger-row">{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <PagedListFooter
        shown={shown}
        total={filtered.length}
        summaryKey="ledger.showing"
        pageSize={pageSize}
        onChange={(action) => setRequested(nextRequestedCount(action, shown, filtered.length, pageSize))}
      />
    </>
  );
}
