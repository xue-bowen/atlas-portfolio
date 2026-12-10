import { useState, type ReactNode } from "react";
import type { LedgerEvent } from "../domain/ledger";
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

export function LedgerEventList({
  events,
  describe,
  selectable,
  selectedEventId,
  onSelect,
  pageSize = DEFAULT_PAGE_SIZE,
}: LedgerEventListProps) {
  const [month, setMonth] = useState("");
  const [requested, setRequested] = useState(pageSize);
  const filtered = newestFirst(events).filter(
    (event) => !month || event.occurredAt.startsWith(month),
  );
  const selectedIndex = selectedEventId
    ? filtered.findIndex((event) => event.id === selectedEventId)
    : -1;
  const shown = visibleRowCount(filtered.length, requested, pageSize, selectedIndex);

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
      <ol className="ledger-list" reversed start={filtered.length}>
        {filtered.slice(0, shown).map((event) => (
          <li key={event.id}>
            {selectable ? (
              <button
                type="button"
                className="ledger-event-button"
                aria-pressed={selectedEventId === event.id}
                onClick={() => onSelect(event.id)}
              >
                <strong>{event.occurredAt}</strong> — {describe(event)}
              </button>
            ) : (
              <>
                <strong>{event.occurredAt}</strong> — {describe(event)}
              </>
            )}
          </li>
        ))}
      </ol>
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
