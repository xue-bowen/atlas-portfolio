import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createI18n, I18nContext } from "../i18n/i18nContext";
import type { Locale } from "../i18n/locales";
import { SecurityProfileForm } from "./SecurityProfileForm";

const renderIn = (locale: Locale, element: ReactElement) =>
  renderToStaticMarkup(<I18nContext.Provider value={createI18n(locale)}>{element}</I18nContext.Provider>);

const noop = () => undefined;

function form(overrides: Partial<Parameters<typeof SecurityProfileForm>[0]> = {}) {
  return (
    <SecurityProfileForm
      historicalPositionSymbols={["VOO"]}
      openPositionSymbols={new Set(["VOO"])}
      positionSymbol="VOO"
      providerSymbol="VOO"
      exchange="NYSE ARCA"
      assetType="ETF"
      lookupStatus="filled"
      lookupName="Vanguard S&P 500 ETF"
      lookupEnabled
      onSelectPosition={noop}
      onProviderSymbolChange={noop}
      onProviderSymbolBlur={noop}
      onExchangeChange={noop}
      onAssetTypeChange={noop}
      onAutoFill={noop}
      onSubmit={noop}
      {...overrides}
    />
  );
}

describe("security profile Auto-fill form", () => {
  it("shows the Auto-fill control, resolved name, and editable mapped fields", () => {
    const markup = renderIn("en", form());
    expect(markup).toContain("Auto-fill");
    expect(markup).toContain("Filled from Yahoo Finance: Vanguard S&amp;P 500 ETF");
    expect(markup).toContain('id="profile-exchange"');
    expect(markup).toContain('value="NYSE ARCA"');
    expect(markup).toContain('<option value="ETF" selected="">ETF</option>');
    expect(markup).toContain("Save security profile");
  });

  it("keeps manual entry available when lookup fails or the bridge is missing", () => {
    const failed = renderIn("en", form({
      lookupStatus: "failed",
      lookupName: undefined,
      exchange: "",
      assetType: "STOCK",
    }));
    expect(failed).toContain("Could not look up this symbol. Enter the exchange and asset type manually.");
    expect(failed).toContain("Save security profile");
    expect(failed).toContain('id="profile-exchange"');

    const unavailable = renderIn("en", form({
      lookupStatus: "unavailable",
      lookupEnabled: false,
      lookupName: undefined,
    }));
    expect(unavailable).toContain("Automatic lookup needs the Yahoo Finance bridge.");
    expect(unavailable).toContain("disabled");
  });

  it("labels Auto-fill in Simplified Chinese", () => {
    const markup = renderIn("zh-Hans", form());
    expect(markup).toContain("自动填写");
    expect(markup).toContain("已从 Yahoo Finance 填写：Vanguard S&amp;P 500 ETF");
  });
});
