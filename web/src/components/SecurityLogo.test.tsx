import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SecurityLogo } from "./SecurityLogo";

describe("SecurityLogo", () => {
  it("renders the monogram first and a decorative lazy Elbstream image", () => {
    const markup = renderToStaticMarkup(<SecurityLogo symbol="AAPL" />);
    expect(markup).toContain("security-logo-monogram");
    expect(markup).toContain(">AAPL<");
    expect(markup).toContain('src="https://api.elbstream.com/logos/symbol/AAPL"');
    expect(markup).toContain('alt=""');
    expect(markup).toContain('loading="lazy"');
    expect(markup).toContain('referrerPolicy="no-referrer"');
    expect(markup).toContain('aria-hidden="true"');
    expect(markup).not.toContain("is-loaded");
  });

  it("looks up the dotted class share first so a hyphen retry can follow", () => {
    const markup = renderToStaticMarkup(<SecurityLogo symbol="BRK.B" />);
    expect(markup).toContain(">BRKB<");
    expect(markup).toContain('src="https://api.elbstream.com/logos/symbol/BRK.B"');
    expect(markup).not.toContain("BRK-B");
  });

  it("uses the mapped market-data symbol for the logo URL", () => {
    const markup = renderToStaticMarkup(<SecurityLogo symbol="BRK.B" lookupSymbol="BRK-B" />);
    expect(markup).toContain(">BRKB<");
    expect(markup).toContain('src="https://api.elbstream.com/logos/symbol/BRK-B"');
  });

  it("keeps the monogram when there is no ticker to look up", () => {
    const markup = renderToStaticMarkup(<SecurityLogo symbol="   " />);
    expect(markup).toContain(">?</");
    expect(markup).not.toContain("<img");
  });
});
