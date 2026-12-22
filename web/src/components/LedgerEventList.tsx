import { isValidElement, useState, type ReactNode } from "react";
import type { LedgerEvent } from "../domain/ledger";
import { INTL_LOCALE, type Locale } from "../i18n/locales";
import type { MessageKey } from "../i18n/messages";
import { useI18n } from "../i18n/useI18n";
import { describeEvent, ledgerIconForType, ledgerRowAmount } from "./describeEvent";
import {
  filterLedgerEvents,
  fxCurrencyOptions,
  LEDGER_CATEGORIES,
  ledgerFiltersActive,
  type LedgerCategory,
  type LedgerCurrencyFilter,
} from "./ledgerEventFilter";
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

const CATEGORY_LABEL: Record<LedgerCategory, MessageKey> = {
  ALL: "ledger.categoryAll",
  STOCKS: "ledger.categoryStocks",
  FX: "ledger.categoryFx",
  OPTIONS: "ledger.categoryOptions",
};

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

function reactNodeText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(reactNodeText).join(" ");
  if (isValidElement<{ children?: ReactNode }>(node)) return reactNodeText(node.props.children);
  return "";
}

export function LedgerEventList({
  events,
  describe,
  selectable,
  selectedEventId,
  onSelect,
  pageSize = DEFAULT_PAGE_SIZE,
}: LedgerEventListProps) {
  const { t, tRef, locale } = useI18n();
  const [month, setMonth] = useState("");
  const [category, setCategory] = useState<LedgerCategory>("ALL");
  const [currency, setCurrency] = useState<LedgerCurrencyFilter>("ALL");
  const [query, setQuery] = useState("");
  const [requested, setRequested] = useState(pageSize);
  const currencyOptions = fxCurrencyOptions(events);
  const filtersActive = ledgerFiltersActive(category, query, month);
  const filtered = filterLedgerEvents(newestFirst(events), {
    category,
    query,
    month,
    currency,
    searchFields: (event) => ({
      typeLabel: t(`eventType.${event.type}`),
      description: [tRef(describeEvent(event)), reactNodeText(describe(event))].filter(Boolean).join(" "),
    }),
  });
  // A selected event that no longer matches stays selected in the parent detail
  // panel; the list simply has no pressed row until the filters include it again.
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

  const resetPaging = () => setRequested(pageSize);
  const resetFilters = () => {
    setMonth("");
    setCategory("ALL");
    setCurrency("ALL");
    setQuery("");
    resetPaging();
  };

  const selectCategory = (next: LedgerCategory) => {
    setCategory(next);
    if (next !== "FX") setCurrency("ALL");
    resetPaging();
  };

  return (
    <>
      <div className="ledger-toolbar">
        <div className="ledger-category-pills" role="group" aria-label={t("ledger.categoryFilter")}>
          {LEDGER_CATEGORIES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={category === value}
              onClick={() => selectCategory(value)}
            >
              {t(CATEGORY_LABEL[value])}
            </button>
          ))}
        </div>
        {category === "FX" && currencyOptions.length > 0 && (
          <div className="ledger-currency-pills" role="group" aria-label={t("ledger.currencyFilter")}>
            <button
              type="button"
              aria-pressed={currency === "ALL"}
              onClick={() => {
                setCurrency("ALL");
                resetPaging();
              }}
            >
              {t("ledger.currencyAll")}
            </button>
            {currencyOptions.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={currency === value}
                onClick={() => {
                  setCurrency(value);
                  resetPaging();
                }}
              >
                {value}
              </button>
            ))}
          </div>
        )}
        <div className="ledger-search">
          <label className="ledger-search-label" htmlFor="ledger-search">
            {t("ledger.search")}
          </label>
          <span className="ledger-search-field">
            <input
              id="ledger-search"
              type="search"
              value={query}
              autoComplete="off"
              placeholder={t("ledger.searchPlaceholder")}
              onChange={(event) => {
                setQuery(event.target.value);
                resetPaging();
              }}
            />
            {query !== "" && (
              <button
                type="button"
                className="ledger-search-clear"
                onClick={() => {
                  setQuery("");
                  resetPaging();
                }}
              >
                {t("ledger.searchClear")}
              </button>
            )}
          </span>
        </div>
        <div className="ledger-toolbar-meta">
          <MonthFilter
            id="ledger-month"
            value={month}
            options={monthOptions(events, (event) => event.occurredAt)}
            onChange={(next) => {
              setMonth(next);
              resetPaging();
            }}
          />
          {filtersActive && (
            <button type="button" className="ledger-reset-filters" onClick={resetFilters}>
              {t("ledger.resetFilters")}
            </button>
          )}
        </div>
      </div>
      {filtersActive && (
        <p className="ledger-filter-status" aria-live="polite">
          {filtered.length === 0
            ? t("ledger.filterEmpty")
            : filtered.length === 1
              ? t("ledger.matchedOne")
              : t("ledger.matched", { count: filtered.length })}
        </p>
      )}
      {filtered.length === 0 ? (
        filtersActive ? null : <p className="ledger-filter-empty">{t("ledger.empty")}</p>
      ) : (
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
      )}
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
