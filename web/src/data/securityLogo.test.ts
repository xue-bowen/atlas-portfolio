import { describe, expect, it } from "vitest";
import {
  elbstreamLogoUrl,
  logoUrlCandidates,
  monogramStyle,
  tickerMonogram,
} from "./securityLogo";

describe("security logo URLs", () => {
  it("maps a plain US ticker to the Elbstream symbol URL", () => {
    expect(logoUrlCandidates(" aapl ")).toEqual([
      "https://api.elbstream.com/logos/symbol/AAPL",
    ]);
    expect(elbstreamLogoUrl("IVV")).toBe("https://api.elbstream.com/logos/symbol/IVV");
  });

  it("retries class shares with a hyphen after the dotted ticker", () => {
    expect(logoUrlCandidates("BRK.B")).toEqual([
      "https://api.elbstream.com/logos/symbol/BRK.B",
      "https://api.elbstream.com/logos/symbol/BRK-B",
    ]);
    expect(logoUrlCandidates("brk.b")).toEqual(logoUrlCandidates("BRK.B"));
  });

  it("keeps an already hyphenated class share as a single candidate", () => {
    expect(logoUrlCandidates("BRK-B")).toEqual([
      "https://api.elbstream.com/logos/symbol/BRK-B",
    ]);
  });

  it("returns no URL for a blank symbol so the monogram stays visible", () => {
    expect(logoUrlCandidates("   ")).toEqual([]);
  });
});

describe("ticker monogram fallback", () => {
  it("uses up to four ticker characters and drops class-share punctuation", () => {
    expect(tickerMonogram("AAPL")).toBe("AAPL");
    expect(tickerMonogram("BRK.B")).toBe("BRKB");
    expect(tickerMonogram("BRK-B")).toBe("BRKB");
    expect(tickerMonogram("F")).toBe("F");
    expect(tickerMonogram("  ")).toBe("?");
  });

  it("picks a stable muted color for the same ticker", () => {
    expect(monogramStyle("AAPL")).toEqual(monogramStyle("aapl"));
    expect(monogramStyle("AAPL").background).toMatch(/^#[0-9a-f]{6}$/i);
    expect(monogramStyle("AAPL").color).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
