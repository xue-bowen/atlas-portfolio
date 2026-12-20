import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../domain/ledger";
import { createI18n, I18nContext } from "../i18n/i18nContext";
import type { Locale } from "../i18n/locales";
import { AutoSplitNotices } from "./AutoSplitNotices";
import { AutoSplitSettings } from "./AutoSplitSettings";
import { LedgerEventList } from "./LedgerEventList";
import type { AutoSplitCandidate, SplitConfirmation, SplitNotice } from "../domain/splitCandidates";

const renderIn = (locale: Locale, element: ReactElement) =>
  renderToStaticMarkup(<I18nContext.Provider value={createI18n(locale)}>{element}</I18nContext.Provider>);

const applied: AutoSplitCandidate = {
  event: {
    id: "auto-split-NVDA-2024-06-10", occurredAt: "2024-06-10", accountId: "anonymous",
    type: "STOCK_SPLIT", symbol: "NVDA", newShares: 10, oldShares: 1,
  },
  before: { quantity: 20, costUsd: 2400, usdCash: 1, totalFeesUsd: 0, realizedPnlUsd: 0 },
  after: { quantity: 200, costUsd: 2400, usdCash: 1, totalFeesUsd: 0, realizedPnlUsd: 0 },
  fractionalShares: false,
};
const confirmation: SplitConfirmation = {
  symbol: "GE", date: "2023-01-04", rawRatio: "1281:1000", newShares: 1281, oldShares: 1000, reason: "suspiciousRatio",
};
const notice: SplitNotice = {
  symbol: "XYZ", date: "2026-11-10", rawRatio: "2:1", newShares: 2, oldShares: 1, reason: "openOptions",
};

describe("automatic split notices", () => {
  it("renders the English banner, confirmation, and open-option notice", () => {
    const markup = renderIn("en", (
      <AutoSplitNotices
        applied={[applied]}
        confirmations={[confirmation]}
        optionNotices={[notice]}
        onUndo={() => {}}
        onApply={() => {}}
        onIgnore={() => {}}
        onDismissApplied={() => {}}
      />
    ));
    expect(markup).toContain("Applied NVDA 10-for-1 split on 2024-06-10");
    expect(markup).toContain("20 → 200 shares, cost unchanged");
  });

  it("hides floating-point noise in applied split share counts", () => {
    const markup = renderIn("en", (
      <AutoSplitNotices
        applied={[{
          ...applied,
          fractionalShares: true,
          before: { ...applied.before, quantity: 0.006100000000000001 },
          after: { ...applied.after, quantity: 0.06595181818181818 },
        }]}
        confirmations={[]}
        optionNotices={[]}
        onUndo={() => {}}
        onApply={() => {}}
        onIgnore={() => {}}
        onDismissApplied={() => {}}
      />
    ));
    expect(markup).toContain("0.0061 → 0.065952 shares, cost unchanged");
    expect(markup).not.toContain("0.006100000000000001");
    expect(markup).not.toContain("0.06595181818181818");
  });

  it("renders the same states in Chinese", () => {
    const markup = renderIn("zh-Hans", (
      <AutoSplitNotices
        applied={[{ ...applied, fractionalShares: true, after: { ...applied.after, quantity: 1.5 } }]}
        confirmations={[confirmation]}
        optionNotices={[notice]}
        onUndo={() => {}}
        onApply={() => {}}
        onIgnore={() => {}}
        onDismissApplied={() => {}}
      />
    ));
    expect(markup).toContain("已自动应用 NVDA 10 换 1 拆股（2024-06-10）");
    expect(markup).toContain("小数股");
    expect(markup).toContain("需要你确认");
    expect(markup).toContain("未平仓期权");
    expect(markup).not.toMatch(/>[^<]*\b(Applied|Undo|Apply|Ignore)\b/);
  });

  it("shows the settings switch, last failure, and ignored row", () => {
    const markup = renderIn("en", (
      <AutoSplitSettings
        enabled
        yahooAvailable
        lastCheckedAt="2026-12-15T15:00:00.000Z"
        lastFailure={{ at: "2026-12-15T15:00:00.000Z", code: "RATE_LIMITED" }}
        ignored={[{ symbol: "GE", date: "2024-04-02" }]}
        unmappedCount={2}
        onEnabledChange={() => {}}
        onCheckNow={() => {}}
        onRestore={() => {}}
      />
    ));
    expect(markup).toContain("Adjust clean splits automatically");
    expect(markup).toContain("Last check failed");
    expect(markup).toContain("rate limited");
    expect(markup).toContain("GE on 2024-04-02");
    expect(markup).toContain("2 symbols have no US security profile");
    const chinese = renderIn("zh-Hans", (
      <AutoSplitSettings
        enabled={false}
        yahooAvailable={false}
        ignored={[]}
        unmappedCount={0}
        onEnabledChange={() => {}}
        onCheckNow={() => {}}
        onRestore={() => {}}
      />
    ));
    expect(chinese).toContain("自动调整干净的拆并股");
    expect(chinese).toContain("尚未检查");
    expect(chinese).toContain("Yahoo Finance");
  });

  it("marks an automatic split in the ledger list and leaves a manual split unmarked", () => {
    const events: LedgerEvent[] = [
      applied.event,
      { ...applied.event, id: "typed-split", occurredAt: "2024-07-01" },
    ];
    const markup = renderIn("en", (
      <LedgerEventList events={events} describe={() => "detail"} selectable={false} selectedEventId={null} onSelect={() => {}} />
    ));
    expect(markup).toContain("Auto");
    expect(markup.match(/auto-split-badge/g)).toHaveLength(1);
  });
});
