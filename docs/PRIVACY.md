# Privacy and local data

Atlas Portfolio has no sign-in, cloud ledger, or application analytics service.
The static web app runs calculations in the browser. Personal transactions are
stored in IndexedDB; security profiles and the one-time migration marker use
localStorage. Market-data cache records use a separate IndexedDB database.
Manual option marks use their own IndexedDB database
(`atlas-portfolio-option-marks`), created only once the ledger has an option
event; they are included in the JSON backup (schema v4).
The last successful historical-performance result (chart points and benchmark
returns derived from the ledger) is kept in localStorage under
`atlas-portfolio.historical-performance.v1` with a hash of its inputs, so the
charts appear immediately after a reload. It is not part of the JSON backup,
is never sent anywhere, and is rebuilt automatically; clearing it is safe.
The interface language (English or Simplified Chinese) is kept in localStorage
under `atlas-portfolio.ui-language.v1` only after you press the language toggle.
It is a display preference only: it is not part of the ledger or JSON backup and
is never sent anywhere.
The app does not send a complete ledger or JSON/CSV import file to its host.

The private trial is served through Sites at
`https://atlas-portfolio.schneider200con.chatgpt.site`. Sites requires platform
sign-in for this owner-only deployment; this does not add cloud ledger storage
to Atlas. The host receives page/asset requests and ordinary network metadata,
while portfolio data remains in that browser's storage. The GitHub repository is
public at https://github.com/xue-bowen/atlas-portfolio; personal ledger data is
not stored in the repository. Moving from a local origin to this host starts a separate ledger;
transfer a backup yourself only when you intend to use that origin.

Each browser origin has separate storage. A locally run version and a future
hosted version will therefore start with separate ledgers. Clearing site data,
using a private browsing window, or moving devices can remove access to the
ledger. Use **Settings → Export JSON backup** regularly and keep that file in
a safe place. The export includes transaction events and security profiles but
does not include market-data cache entries. **Import JSON backup** replaces the
local ledger; **Merge transactions** adds reviewed events from JSON or CSV.

An origin is the protocol, host, and port; URL paths are not separate storage
boundaries. On the default GitHub Pages domain, other project sites under
`xue-bowen.github.io` share the same browser origin and can access this origin's
storage. Use a dedicated host if other projects on that domain are not trusted.

The browser makes direct HTTPS requests to third-party market-data services:

| Service | Request data | Purpose |
| --- | --- | --- |
| Frankfurter (`api.frankfurter.dev`) | Currency pairs and requested dates | Reference FX rates for valuation |
| Eastmoney (`push2his.eastmoney.com`) | Mapped security symbols and requested dates/ranges | Ordinary US holdings closes and adjusted IVV/QQQ benchmark history |
| Yahoo Finance bridge (local `/api/yahoo-chart`, or configured Cloudflare Worker host) | Mapped security symbol, or a ticker typed for Buy, in-kind contribution, import, or security-profile Auto-fill | Current/historical US daily closes, adjusted benchmark prices, and security type/exchange lookup; the bridge contacts `query1.finance.yahoo.com` |
| ETF holdings bridge (local `/api/etf-holdings`, or the same Cloudflare Worker host) | Mapped US ETF ticker, plus optional page and search text, only after opening the ETF holdings tab | Full underlying holdings, expense ratio, and sector or country weights; the bridge contacts Vanguard investor JSON first, then public issuer holdings files (SPDR, Invesco, iShares, Schwab), then StockAnalysis top holdings, and SEC EDGAR N-PORT only as a last resort |
| TradingView (`tradingview.com`) | A symbol in the opened URL, only after clicking a chart link | External market chart |
| Elbstream (`api.elbstream.com`) | Holding ticker in the logo image URL | Company and ETF logos on the holdings list |

Those services can see the request and ordinary network metadata such as the
browser's IP address. A mapped security symbol, or a ticker entered for lookup,
may reveal an interest in that security; the app does not send transaction
quantities, account IDs, or a full portfolio to these services. Lookup uses the
same Yahoo bridge as quote refresh and does not add a new host. Logo requests
go to Elbstream with
`referrerPolicy="no-referrer"` so the image host receives the ticker without
the Atlas page URL. If a logo is missing or fails to load, the holdings list
keeps a local ticker monogram and does not retry other logo hosts. Review each
service's own privacy terms before using its data. Atlas does not control their
retention or availability.

Local development enables the Yahoo bridge automatically. A production build
uses it only when `VITE_YAHOO_BRIDGE_URL` is configured. The bridge forwards
the symbol with fixed daily-history parameters, without browser cookies,
transaction amounts, accounts, or ledger files. A configured bridge host also
receives the symbol, client IP, and ordinary network metadata. The optional
Cloudflare Worker uses the client IP for a coarse rate limit and caches only
successful public chart JSON for 15 minutes. It may obtain an anonymous Yahoo
A3 cookie from `fc.yahoo.com` and a crumb from `query1.finance.yahoo.com` for
one retry after 401/403. These belong to that bridge request only; they are
not browser cookies, are never sent to the frontend, and are not persisted in
the market cache or ledger. No Yahoo account, transaction amount, account
identifier, or ledger file is forwarded. The bridge does not add application
request logging; Cloudflare and Yahoo handle ordinary hosting/network metadata
under their own terms. This is unofficial third-party market data; review
[Yahoo's terms](https://legal.yahoo.com/us/en/yahoo/terms/otos/index.html).
The MIT source license does not grant rights to third-party data. See
[Yahoo setup](YAHOO_FINANCE.md) for hosting and current connectivity limits.

The GitHub repository is public at https://github.com/xue-bowen/atlas-portfolio.
Do not put personal investment data, backups, account identifiers, or
access tokens into issues, screenshots, commits, or pull requests.
