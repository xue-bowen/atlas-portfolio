export const ELBSTREAM_LOGO_ORIGIN = "https://api.elbstream.com";
export const ELBSTREAM_LOGO_PATH = "/logos/symbol";

const MONOGRAM_PALETTE = [
  { background: "#e4ebf7", color: "#2a4570" },
  { background: "#e3f0e8", color: "#215c3a" },
  { background: "#f3e8dc", color: "#6a4320" },
  { background: "#efe4f4", color: "#5a3470" },
  { background: "#f6e6e6", color: "#7a3030" },
  { background: "#e4f1f3", color: "#1f5560" },
  { background: "#eeeeda", color: "#55551f" },
  { background: "#e8e8ee", color: "#3a3a48" },
] as const;

export interface MonogramStyle {
  background: string;
  color: string;
}

export function normalizeLogoTicker(symbol: string): string {
  return symbol.trim().toUpperCase();
}

export function elbstreamLogoUrl(ticker: string): string {
  return `${ELBSTREAM_LOGO_ORIGIN}${ELBSTREAM_LOGO_PATH}/${encodeURIComponent(ticker)}`;
}

/** Primary URL uses the stored ticker; class shares also retry the Yahoo-style hyphen form. */
export function logoUrlCandidates(symbol: string): string[] {
  const ticker = normalizeLogoTicker(symbol);
  if (!ticker) return [];
  const urls = [elbstreamLogoUrl(ticker)];
  if (ticker.includes(".")) {
    const hyphenated = ticker.replaceAll(".", "-");
    if (hyphenated !== ticker) urls.push(elbstreamLogoUrl(hyphenated));
  }
  return urls;
}

export function tickerMonogram(symbol: string): string {
  const compact = normalizeLogoTicker(symbol).replace(/[.-]/g, "");
  return compact.slice(0, 4) || "?";
}

function hashTicker(ticker: string): number {
  let hash = 0;
  for (let index = 0; index < ticker.length; index += 1) {
    hash = (hash * 31 + ticker.charCodeAt(index)) >>> 0;
  }
  return hash;
}

export function monogramStyle(symbol: string): MonogramStyle {
  const ticker = normalizeLogoTicker(symbol) || "?";
  return MONOGRAM_PALETTE[hashTicker(ticker) % MONOGRAM_PALETTE.length];
}
