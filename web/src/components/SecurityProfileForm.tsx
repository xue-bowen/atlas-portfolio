import type { FormEvent } from "react";
import type { MarketDataAssetType } from "../domain/marketData";
import { useI18n } from "../i18n/useI18n";

export type SecurityProfileLookupStatus =
  | "idle"
  | "lookingUp"
  | "filled"
  | "failed"
  | "unsupported"
  | "unavailable";

interface SecurityProfileFormProps {
  historicalPositionSymbols: readonly string[];
  openPositionSymbols: ReadonlySet<string>;
  positionSymbol: string;
  providerSymbol: string;
  exchange: string;
  assetType: MarketDataAssetType;
  lookupStatus: SecurityProfileLookupStatus;
  lookupName?: string;
  lookupEnabled: boolean;
  onSelectPosition: (positionSymbol: string) => void;
  onProviderSymbolChange: (symbol: string) => void;
  onProviderSymbolBlur: () => void;
  onExchangeChange: (exchange: string) => void;
  onAssetTypeChange: (assetType: MarketDataAssetType) => void;
  onAutoFill: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

export function SecurityProfileForm({
  historicalPositionSymbols,
  openPositionSymbols,
  positionSymbol,
  providerSymbol,
  exchange,
  assetType,
  lookupStatus,
  lookupName,
  lookupEnabled,
  onSelectPosition,
  onProviderSymbolChange,
  onProviderSymbolBlur,
  onExchangeChange,
  onAssetTypeChange,
  onAutoFill,
  onSubmit,
}: SecurityProfileFormProps) {
  const { t } = useI18n();
  const lookupMessage =
    lookupStatus === "lookingUp" ? t("profiles.lookingUp")
      : lookupStatus === "filled"
        ? (lookupName
          ? t("profiles.lookupFilled", { name: lookupName })
          : t("profiles.lookupFilledNoName"))
        : lookupStatus === "failed" ? t("profiles.lookupFailed")
          : lookupStatus === "unsupported" ? t("profiles.lookupUnsupported")
            : lookupStatus === "unavailable" ? t("profiles.lookupUnavailable")
              : undefined;

  return (
    <form className="security-profile-form" onSubmit={onSubmit}>
      <label htmlFor="profile-position-symbol">
        {t("profiles.position")}
        <select
          id="profile-position-symbol"
          value={positionSymbol}
          onChange={(event) => onSelectPosition(event.target.value)}
          required
        >
          <option value="">{t("profiles.selectPosition")}</option>
          {historicalPositionSymbols.map((symbol) => (
            <option key={symbol} value={symbol}>
              {openPositionSymbols.has(symbol) ? symbol : t("profiles.closedOption", { symbol })}
            </option>
          ))}
        </select>
      </label>

      <label htmlFor="profile-provider-symbol">
        {t("profiles.providerSymbol")}
        <input
          id="profile-provider-symbol"
          value={providerSymbol}
          onChange={(event) => onProviderSymbolChange(event.target.value)}
          onBlur={onProviderSymbolBlur}
          placeholder={t("form.example", { value: "VOO" })}
          required
        />
      </label>

      <div className="security-profile-lookup">
        <button
          type="button"
          onClick={onAutoFill}
          disabled={!lookupEnabled || lookupStatus === "lookingUp" || !providerSymbol.trim()}
        >
          {t("profiles.autoFill")}
        </button>
        {lookupMessage && (
          <p className="settings-footnote" role="status">{lookupMessage}</p>
        )}
      </div>

      <label htmlFor="profile-exchange">
        {t("profiles.exchange")}
        <input
          id="profile-exchange"
          value={exchange}
          onChange={(event) => onExchangeChange(event.target.value)}
          placeholder={t("form.example", { value: "NYSE ARCA" })}
          required
        />
      </label>

      <label htmlFor="profile-asset-type">
        {t("profiles.assetType")}
        <select
          id="profile-asset-type"
          value={assetType}
          onChange={(event) => onAssetTypeChange(event.target.value as MarketDataAssetType)}
        >
          <option value="STOCK">{t("assetType.STOCK")}</option>
          <option value="ETF">{t("assetType.ETF")}</option>
        </select>
      </label>

      <label htmlFor="profile-currency">
        {t("profiles.quoteCurrency")}
        <input id="profile-currency" value="USD" readOnly />
      </label>

      <button type="submit">{t("profiles.save")}</button>
    </form>
  );
}
