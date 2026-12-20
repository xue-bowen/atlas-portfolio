import type { SecurityQuoteResolution } from "../data/cachedSecurityQuoteService";
import type { HoldingsValuationPosition } from "../domain/calculateHoldingsValuation";
import type { I18n } from "../i18n/i18nContext";
import { messageRef, type MessageRef } from "../i18n/translate";

export type PositionQuoteState =
  | { status: "LOADING" }
  | { status: "RESOLVED"; resolution: SecurityQuoteResolution }
  | { status: "ERROR"; error: MessageRef };

export type PositionQuoteStates = Record<string, PositionQuoteState>;

export function describeSecurityQuoteStatus(
  resolution: SecurityQuoteResolution,
): MessageRef {
  const status = messageRef(
    resolution.status === "PROVIDER_FRESH"
      ? "dataStatus.providerFresh"
      : resolution.status === "CACHE_FRESH"
        ? "dataStatus.cacheFresh"
        : "dataStatus.staleCache",
  );

  return resolution.refreshError
    ? messageRef("dataStatus.refreshUnavailable", { status })
    : status;
}

/** A row chip only when the quote is stale or missing. Fresh quotes stay quiet. */
export function holdingQuoteAlert(
  position: HoldingsValuationPosition,
  quoteState: PositionQuoteState | undefined,
  t: I18n["t"],
  tRef: I18n["tRef"],
): { status: "stale" | "missing"; label: string } | null {
  if (position.status === "VALUED") {
    if (quoteState?.status === "RESOLVED" && quoteState.resolution.status === "CACHE_STALE") {
      return { status: "stale", label: tRef(describeSecurityQuoteStatus(quoteState.resolution)) };
    }
    return null;
  }
  if (position.status === "MISSING_SECURITY_IDENTIFIER") {
    return { status: "missing", label: t("positions.profileRequired") };
  }
  if (quoteState?.status === "LOADING") {
    return { status: "missing", label: t("positions.loadingQuote") };
  }
  if (quoteState?.status === "ERROR") {
    return { status: "missing", label: tRef(quoteState.error) };
  }
  return { status: "missing", label: t("positions.quoteUnavailable") };
}
