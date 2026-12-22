/** @vitest-environment jsdom */
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import type { LedgerEvent } from "../domain/ledger";
import { I18nProvider } from "../i18n/I18nProvider";
import { LedgerEventList } from "./LedgerEventList";

const accountId = "anonymous";

const mixed: LedgerEvent[] = [
  { id: "deposit", occurredAt: "2026-01-01", accountId, type: "CNY_DEPOSIT", amountCny: 1000, note: "payroll" },
  { id: "usd-in", occurredAt: "2026-01-01", accountId, type: "USD_DEPOSIT", amountUsd: 200 },
  { id: "fx", occurredAt: "2026-01-02", accountId, type: "FX_TO_USD", amountCny: 700, amountUsd: 100 },
  { id: "buy-voo", occurredAt: "2026-01-03", accountId, type: "BUY", symbol: "VOO", quantity: 1, priceUsd: 500, feeUsd: 0, note: "core holding" },
  { id: "div-voo", occurredAt: "2026-02-01", accountId, type: "DIVIDEND", symbol: "VOO", grossAmountUsd: 2, withholdingTaxUsd: 0 },
  { id: "interest-hkd", occurredAt: "2026-02-02", accountId, type: "INTEREST", currency: "HKD", amount: 12.5 },
  { id: "sell-yum", occurredAt: "2026-03-01", accountId, type: "SELL", symbol: "YUM", quantity: 1, priceUsd: 140, feeUsd: 0 },
  {
    id: "option-yum",
    occurredAt: "2026-12-18",
    accountId,
    type: "OPTION_TRADE",
    underlying: "YUM",
    expiry: "2027-01-15",
    strike: 140,
    right: "PUT",
    multiplier: 100,
    action: "SELL_TO_OPEN",
    contracts: 1,
    premiumUsd: 2.5,
    feeUsd: 0,
    note: "cash secured",
  },
];

function pagedFx(count: number): LedgerEvent[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `fx-${index}`,
    occurredAt: new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10),
    accountId,
    type: "FX_TO_USD" as const,
    amountCny: 70,
    amountUsd: 10,
  }));
}

function setNativeValue(element: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

describe("LedgerEventList filters", () => {
  let container: HTMLDivElement;
  let root: Root;

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  async function render(element: ReactElement) {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(<I18nProvider initialLocale="en">{element}</I18nProvider>);
    });
  }

  function list(events: readonly LedgerEvent[], selectedEventId: string | null = null) {
    return (
      <LedgerEventList
        events={events}
        describe={(event) => event.note ?? event.id}
        selectable
        selectedEventId={selectedEventId}
        onSelect={() => undefined}
        pageSize={20}
      />
    );
  }

  function pill(label: string) {
    return [...container.querySelectorAll(".ledger-category-pills button")].find(
      (button) => button.textContent === label,
    ) as HTMLButtonElement;
  }

  function currencyPill(label: string) {
    return [...container.querySelectorAll(".ledger-currency-pills button")].find(
      (button) => button.textContent === label,
    ) as HTMLButtonElement;
  }

  function rowIds() {
    return [...container.querySelectorAll(".ledger-row-sub")].map((node) => node.textContent ?? "");
  }

  it("renders exactly four category pills and filters stocks, FX and options", async () => {
    await render(list(mixed));
    const labels = [...container.querySelectorAll(".ledger-category-pills button")].map((button) => button.textContent);
    expect(labels).toEqual(["All", "Stocks", "FX", "Options"]);
    expect(container.querySelectorAll("li")).toHaveLength(8);
    expect(container.querySelector(".ledger-currency-pills")).toBeNull();

    await act(async () => {
      pill("Stocks").click();
    });
    expect(container.textContent).toContain("2 matching transactions");
    expect(rowIds().join(" ")).toContain("sell-yum");
    expect(rowIds().join(" ")).toContain("core holding");
    expect(container.textContent).not.toContain("payroll");
    expect(container.textContent).not.toContain("div-voo");
    expect(container.querySelector(".ledger-currency-pills")).toBeNull();

    await act(async () => {
      pill("FX").click();
    });
    expect(container.textContent).toContain("5 matching transactions");
    expect(container.querySelectorAll("li")).toHaveLength(5);
    expect([...container.querySelectorAll(".ledger-currency-pills button")].map((button) => button.textContent)).toEqual([
      "All currencies",
      "CNY",
      "USD",
      "HKD",
    ]);

    await act(async () => {
      pill("Options").click();
    });
    expect(container.textContent).toContain("cash secured");
    expect(container.querySelectorAll("li")).toHaveLength(1);
  });

  it("searches by symbol, note, date and type label, and composes with month", async () => {
    await render(list(mixed));
    const search = container.querySelector("#ledger-search") as HTMLInputElement;

    await act(async () => {
      setNativeValue(search, "voo");
    });
    expect(container.textContent).toContain("2 matching transactions");
    expect(container.textContent).toContain("core holding");
    expect(container.textContent).toContain("div-voo");

    await act(async () => {
      setNativeValue(search, "payroll");
    });
    expect(container.querySelectorAll("li")).toHaveLength(1);
    expect(container.textContent).toContain("payroll");

    await act(async () => {
      setNativeValue(search, "2026-12");
    });
    expect(container.textContent).toContain("cash secured");
    expect(container.querySelectorAll("li")).toHaveLength(1);

    await act(async () => {
      setNativeValue(search, "option trade");
    });
    expect(container.querySelectorAll("li")).toHaveLength(1);

    await act(async () => {
      setNativeValue(search, "yum");
    });
    const month = container.querySelector("#ledger-month") as HTMLSelectElement;
    await act(async () => {
      setNativeValue(month, "2026-03");
    });
    expect(container.textContent).toContain("1 matching transaction");
    expect(container.textContent).toContain("sell-yum");
    expect(container.textContent).not.toContain("cash secured");
  });

  it("shows an empty filter state, clears search, and resets every filter", async () => {
    await render(list(mixed, "buy-voo"));
    const search = container.querySelector("#ledger-search") as HTMLInputElement;
    await act(async () => {
      pill("FX").click();
      setNativeValue(search, "zzzz");
    });
    expect(container.textContent).toContain("No transactions match these filters.");
    expect(container.querySelectorAll("li")).toHaveLength(0);
    expect(container.querySelector('.ledger-event-button[aria-pressed="true"]')).toBeNull();

    const clear = [...container.querySelectorAll("button")].find((button) => button.textContent === "Clear search");
    await act(async () => {
      clear?.click();
    });
    expect(container.querySelectorAll("li")).toHaveLength(5);

    await act(async () => {
      pill("Stocks").click();
    });
    const reset = [...container.querySelectorAll("button")].find((button) => button.textContent === "Reset filters");
    await act(async () => {
      reset?.click();
    });
    expect(container.querySelectorAll("li")).toHaveLength(8);
    expect(pill("All").getAttribute("aria-pressed")).toBe("true");
    expect((container.querySelector("#ledger-search") as HTMLInputElement).value).toBe("");
    expect(container.textContent).not.toContain("matching transactions");
  });

  it("resets the paged window when category or search changes", async () => {
    await render(list(pagedFx(25)));
    expect(container.querySelectorAll("li")).toHaveLength(20);
    const showAll = [...container.querySelectorAll("button")].find((button) => button.textContent === "Show all");
    await act(async () => {
      showAll?.click();
    });
    expect(container.querySelectorAll("li")).toHaveLength(25);

    await act(async () => {
      pill("FX").click();
    });
    expect(container.querySelectorAll("li")).toHaveLength(20);
    expect(container.textContent).toContain("25 matching transactions");
    expect(container.textContent).toContain("Showing 20 of 25 transactions");

    await act(async () => {
      showAll?.click();
    });
    const search = container.querySelector("#ledger-search") as HTMLInputElement;
    await act(async () => {
      setNativeValue(search, "fx-");
    });
    expect(container.querySelectorAll("li")).toHaveLength(20);
  });

  it("filters FX events by currency and resets the currency pill when leaving FX", async () => {
    await render(list(mixed));
    await act(async () => {
      pill("FX").click();
    });
    expect(currencyPill("All currencies").getAttribute("aria-pressed")).toBe("true");

    await act(async () => {
      currencyPill("CNY").click();
    });
    expect(container.textContent).toContain("2 matching transactions");
    expect(container.textContent).toContain("payroll");
    expect(container.textContent).toContain("fx");
    expect(container.textContent).not.toContain("usd-in");
    expect(container.textContent).not.toContain("interest-hkd");

    await act(async () => {
      currencyPill("USD").click();
    });
    expect(container.textContent).toContain("3 matching transactions");
    expect(container.textContent).toContain("usd-in");
    expect(container.textContent).toContain("div-voo");
    expect(container.textContent).toContain("fx");
    expect(container.textContent).not.toContain("payroll");

    await act(async () => {
      currencyPill("HKD").click();
    });
    expect(container.textContent).toContain("1 matching transaction");
    expect(container.textContent).toContain("interest-hkd");

    await act(async () => {
      pill("Stocks").click();
    });
    expect(container.querySelector(".ledger-currency-pills")).toBeNull();

    await act(async () => {
      pill("FX").click();
    });
    expect(currencyPill("All currencies").getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelectorAll("li")).toHaveLength(5);

    await act(async () => {
      currencyPill("HKD").click();
    });
    const reset = [...container.querySelectorAll("button")].find((button) => button.textContent === "Reset filters");
    await act(async () => {
      reset?.click();
    });
    expect(pill("All").getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector(".ledger-currency-pills")).toBeNull();
    expect(container.querySelectorAll("li")).toHaveLength(8);
  });
});
