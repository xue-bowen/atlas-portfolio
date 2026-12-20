import { useState } from "react";
import {
  logoUrlCandidates,
  monogramStyle,
  normalizeLogoTicker,
  tickerMonogram,
} from "../data/securityLogo";

interface SecurityLogoProps {
  /** Position ticker shown in the holdings row; used for the monogram. */
  symbol: string;
  /** Market-data ticker used for the logo lookup when a profile maps a different symbol. */
  lookupSymbol?: string;
}

/** Circular holding badge: muted ticker monogram first, Elbstream logo after a successful load. */
export function SecurityLogo({ symbol, lookupSymbol }: SecurityLogoProps) {
  const ticker = normalizeLogoTicker(lookupSymbol ?? symbol);
  const candidates = logoUrlCandidates(ticker);
  const monogram = tickerMonogram(symbol);
  const colors = monogramStyle(symbol);
  const [loadState, setLoadState] = useState({ ticker, attempt: 0, loaded: false });
  const current = loadState.ticker === ticker ? loadState : { ticker, attempt: 0, loaded: false };
  const src = candidates[current.attempt];

  return (
    <span
      className="security-logo"
      aria-hidden="true"
      data-testid={`security-logo-${symbol}`}
    >
      <span
        className={monogram.length >= 4 ? "security-logo-monogram is-compact" : "security-logo-monogram"}
        style={{ background: colors.background, color: colors.color }}
      >
        {monogram}
      </span>
      {src && (
        <img
          src={src}
          alt=""
          width={36}
          height={36}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className={current.loaded ? "is-loaded" : undefined}
          onLoad={() => setLoadState({ ticker, attempt: current.attempt, loaded: true })}
          onError={() => setLoadState({ ticker, attempt: current.attempt + 1, loaded: false })}
        />
      )}
    </span>
  );
}
