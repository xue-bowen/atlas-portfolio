import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { calculateUsdCashHistory } from "../domain/calculateUsdCashHistory";
import type { LedgerEvent } from "../domain/ledger";
import { LedgerEventList } from "./LedgerEventList";
import { monthOptions, newestFirst, nextRequestedCount, visibleRowCount } from "./pagedWindow";
import { UsdCashHistoryTable } from "./UsdCashHistoryTable";

function anonymousLedger(count: number): LedgerEvent[] {
  const events: LedgerEvent[] = [
    { id: "deposit", occurredAt: "2026-01-01", accountId: "anonymous", type: "CNY_DEPOSIT", amountCny: 1_000_000 },
  ];
  for (let index = 0; index < count - 1; index += 1) {
    events.push({
      id: `fx-${index}`,
      occurredAt: new Date(Date.UTC(2026, 0, 2 + index)).toISOString().slice(0, 10),
      accountId: "anonymous",
      type: "FX_TO_USD",
      amountCny: 70,
      amountUsd: 10,
    });
  }
  return events;
}

const usd = (value: number) => `$${value.toFixed(2)}`;

describe("paged window helpers", () => {
  it("windows 0, 5 and 45 items", () => {
    expect(visibleRowCount(0, 20)).toBe(0);
    expect(visibleRowCount(5, 20)).toBe(5);
    expect(visibleRowCount(45, 20)).toBe(20);
    expect(nextRequestedCount("MORE", 20, 45)).toBe(40);
    expect(nextRequestedCount("MORE", 40, 45)).toBe(45);
    expect(nextRequestedCount("ALL", 20, 45)).toBe(45);
    expect(nextRequestedCount("FEWER", 45, 45)).toBe(20);
  });

  it("widens the window to keep an item visible", () => {
    expect(visibleRowCount(60, 20, 20, 33)).toBe(40);
    expect(visibleRowCount(60, 20, 20, 5)).toBe(20);
    expect(visibleRowCount(60, 20, 20, -1)).toBe(20);
  });

  it("orders for display without mutating and lists months newest first", () => {
    const source = [1, 2, 3];
    expect(newestFirst(source)).toEqual([3, 2, 1]);
    expect(source).toEqual([1, 2, 3]);
    expect(monthOptions(["2026-01-03", "2026-02-01", "2026-01-09"], (date) => date)).toEqual([
      { month: "2026-02", count: 1 },
      { month: "2026-01", count: 2 },
    ]);
  });
});

describe("UsdCashHistoryTable", () => {
  it("shows the latest 20 rows newest first with chronological balances", () => {
    const history = calculateUsdCashHistory(anonymousLedger(46));
    expect(history).toHaveLength(45);
    const before = structuredClone(history);
    const markup = renderToStaticMarkup(<UsdCashHistoryTable transactions={history} formatUsd={usd} />);
    const rows = [...markup.matchAll(/<tr><td>(\d{4}-\d{2}-\d{2})<\/td>.*?<td>(\$[\d.]+)<\/td><\/tr>/g)];
    expect(rows).toHaveLength(20);
    expect(rows[0][1]).toBe(history.at(-1)!.occurredAt);
    expect(rows[0][2]).toBe(usd(history.at(-1)!.balanceUsd));
    expect(rows[0][2]).toBe("$450.00");
    expect(rows[19][2]).toBe("$260.00");
    expect(markup).toContain("Showing 20 of 45 USD cash movements");
    expect(markup).toContain("Show 20 more");
    expect(markup).toContain("Show all");
    expect(markup).not.toContain("Show fewer");
    expect(history).toEqual(before);
  });

  it("omits paging controls for short histories", () => {
    const markup = renderToStaticMarkup(<UsdCashHistoryTable transactions={calculateUsdCashHistory(anonymousLedger(6))} formatUsd={usd} />);
    expect(markup.match(/<tr>/g)).toHaveLength(6); // header + 5 rows
    expect(markup).not.toContain("Show all");
  });
});

describe("LedgerEventList", () => {
  const ledger = anonymousLedger(60);
  const render = (selectedEventId: string | null) => renderToStaticMarkup(
    <LedgerEventList
      events={ledger}
      describe={(event) => event.id}
      selectable
      selectedEventId={selectedEventId}
      onSelect={() => undefined}
    />,
  );

  it("renders the newest 20 of 60 events", () => {
    const markup = render(null);
    expect(markup.match(/<li>/g)).toHaveLength(20);
    expect(markup.indexOf(ledger.at(-1)!.id)).toBeLessThan(markup.indexOf(ledger.at(-2)!.id));
    expect(markup).not.toContain(">deposit<");
    expect(markup).toContain("Showing 20 of 60 transactions");
    expect(markup).toContain("All months");
  });

  it("expands to include an older selected event", () => {
    const markup = render("deposit");
    expect(markup.match(/<li>/g)).toHaveLength(60);
    expect(markup).toContain('aria-pressed="true"');
  });
});
