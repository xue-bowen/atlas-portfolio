# Atlas Portfolio

[中文说明](README.zh-CN.md)

Atlas Portfolio is a browser-local investment ledger for a multi-currency portfolio. It records CNY funding, foreign-exchange conversions, USD security trades, dividends, and fees, then calculates moving-average cost, realized P&L, CNY portfolio value, XIRR, USD time-weighted return, and, when dividend- and split-adjusted closes are available, a comparison with IVV and QQQ.

The app has no accounts and no cloud ledger. Each browser origin (protocol, host, and port) keeps its own data. The public site is [Atlas Portfolio on GitHub Pages](https://xue-bowen.github.io/atlas-portfolio/). The first visit shows an anonymous demo ledger; click **Start with an empty personal ledger** before recording your own history.

The source repository is https://github.com/xue-bowen/atlas-portfolio.

## Features

- CNY and USD deposits and withdrawals, CNY-to-USD and USD-to-CNY conversion, USD security buys and sells, cash and reinvested dividends, after-tax interest in USD, HKD, and CNY, USD expenses, in-kind cashback share contributions, and manual stock splits or reverse splits.
- Open positions with moving-average USD cost, realized USD P&L, CNY/USD/HKD cash balances, and holdings valuation from saved security profiles.
- Performance summary: CNY net asset value, net contributions, total CNY P&L, annualized CNY XIRR (ACTUAL/365), and USD time-weighted return.
- Growth charts under **Historical portfolio performance**, calculated automatically after the ledger and security profiles are ready. They show CNY portfolio value and USD TWR, with IVV and QQQ comparison lines when adjusted closes exist. **Recalculate** runs the calculation again. The last result stays in the browser so the charts reappear after a refresh; if the ledger has changed, a **Stale** badge appears while it updates. If some dates cannot be valued, the longest usable range is plotted as **Partial history**, and problems are grouped by kind and security rather than listed once per date.
- **USD cash transaction history** and **Personal ledger** lists are newest-first. They show 20 rows at a time, with **Show 20 more**, **Show all**, **Show fewer**, and a **Month** filter. Running USD balances are still computed in chronological order.
- Every addition, edit, deletion, or full import is re-sorted by date and validated as one timeline before it is saved. Same-day events keep their original order.
- US stock and ETF options (calls and puts, long and short): buy/sell to open and close, expiration, exercise and assignment, open option positions with marks, unrealized P/L, days to expiry and covered / cash-secured / naked labels. See [Options](docs/OPTIONS.md).
- Local backup and merge tools, described below.

## Language

The interface is available in English and Simplified Chinese. On first visit, a Chinese browser language (including zh-TW and zh-HK) shows Simplified Chinese; anything else shows English. Switch with the **中文 / English** toggle at the bottom of the left sidebar on desktop, or in the **More** menu and **Settings** on mobile. The choice is saved in this browser only and does not change the ledger, security profiles, or JSON backups; stored data such as notes keeps the text it was entered with. See [Interface language](docs/I18N.md).

## Live site

The public site is https://xue-bowen.github.io/atlas-portfolio/. It does not require a sign-in. The ledger still lives only in that browser origin.

There is also a separate private [ChatGPT Sites trial](https://atlas-portfolio.schneider200con.chatgpt.site/) that requires a ChatGPT account with access. That host does not add a cloud ledger.

The published Pages site is updated only by a manual workflow dispatch; pushing to the repository does not deploy it. After a change lands on `main`, the live site stays on the previous build until someone runs the workflow.

## Privacy and local storage

Atlas has no application sign-in, cloud ledger, or analytics service. Calculations run in the browser.

- Ledger events are stored in IndexedDB.
- Security profiles and a one-time migration marker use localStorage.
- Market-data cache uses a separate IndexedDB database.
- The last historical-performance result is kept in localStorage so charts can reappear after a reload. It is not part of the JSON backup and is never sent to a server.

Clearing site data, using a private window, changing browsers or devices, or switching origins does not migrate the ledger. Export a JSON backup and import it yourself when you intend to use another origin. On the default `xue-bowen.github.io` host, other Pages projects under the same host share one browser origin and therefore the same storage.

See [Privacy and local data](docs/PRIVACY.md) for storage details and which third-party requests the app makes, including Elbstream logo images for current holdings.

## Data sources

Quotes are taken from the local cache first, then Yahoo Finance when a bridge is configured, then Eastmoney as a fallback. FX reference rates come from Frankfurter (`api.frankfurter.dev`). Holdings logos come from Elbstream (`api.elbstream.com`); if a logo is missing, the list shows a ticker monogram instead.

IVV and QQQ comparisons use dividend- and split-adjusted closes. The app prefers a complete local adjusted series, then the configured Yahoo Finance source, then Eastmoney's forward-adjusted daily series. The start and end values of a comparison stay on the same source. If adjusted values are missing, the comparison is shown as unavailable; unadjusted prices are not substituted.

Local `npm run dev` enables a Yahoo daily-chart bridge automatically. A static production build uses Yahoo only when `VITE_YAHOO_BRIDGE_URL` is set at build time. The public Pages build is configured with `https://atlas-yahoo-chart.atlas-portfolio.workers.dev/api/yahoo-chart`. If the bridge is unset or Yahoo fails, Eastmoney automatic quotes and benchmarks still work, together with any existing cache.

USD ETF holdings in Portfolio can open an **ETF holdings** tab for the full underlying list, expense ratio, as-of date, and sector or country weights. That tab calls `/api/etf-holdings` on the same local bridge or configured Worker. The bridge reads Vanguard JSON for Vanguard funds, including bond ETFs, and public issuer holdings files for other major US ETFs. The Worker must be redeployed before the hosted site can load those holdings.

Quotes and FX rates are for reference. When required data is missing, the app shows that a figure cannot be calculated instead of filling in zero. CSV parsing, storage, and historical valuation for market prices are implemented, but the in-browser market-price import control is still deferred. See [market-price CSV](docs/MARKET_PRICE_CSV.md), [performance metrics](docs/PERFORMANCE_METRICS.md), and [Yahoo Finance setup](docs/YAHOO_FINANCE.md).

## Backup and restore

In **Settings → Local backup**:

- **Export JSON backup** downloads the local ledger events and security profiles (schema v4 once the ledger has options, schema v5 once it has a USD deposit or withdrawal). It does not include the market-data cache or the saved chart result.
- **Import JSON backup** replaces the current ledger and security profiles completely.
- **Merge transactions** previews and merges an Atlas JSON backup, a raw event array, or a [generic CSV](docs/CSV_IMPORT.md). Events with the same ID are skipped; conflicting IDs or an invalid resulting timeline are rejected. Security profiles in a merge file are not merged.

Export a backup before a large backfill. The repository must contain only source code, anonymous examples, and documentation. Do not commit real transactions, account numbers, broker statements, API keys, or personal backups.

## Local development

You need Node.js 20.19+ or 22.12+, npm, and a modern browser.

```bash
git clone https://github.com/xue-bowen/atlas-portfolio.git
cd atlas-portfolio/web
npm ci
npm run dev
```

Open the local URL printed in the terminal.

## Tests

From `web`:

- `npm test` runs the Vitest suite (calculations, import, list paging, and historical performance).
- `npm run lint` lints the web app and the Yahoo Worker.
- `npm run build` produces a static site.
- `npm run build:pages` produces the same site with the `/atlas-portfolio/` base path used on GitHub Pages.

`npm test`, `npm run lint`, and both build commands also cover the Worker tests, lint, and TypeScript checks; you do not need a second dependency install.

## Deployment

GitHub Pages is published by the manually dispatched workflow **Deploy Atlas Portfolio to GitHub Pages** (`.github/workflows/pages.yml`). Pushes do not deploy. The workflow runs only from `main`. It installs dependencies in `web`, runs `npm test` and `npm run lint`, builds with `npm run build:pages`, and injects the repository Actions variable `VITE_YAHOO_BRIDGE_URL` when that variable is set.

To publish a later update, run that workflow from `main` in **Actions → Deploy Atlas Portfolio to GitHub Pages**, then confirm the deployment URL. Step-by-step hosting notes, including the optional Cloudflare Worker, are in [Deployment](docs/DEPLOYMENT.md).

The Yahoo Worker lives in `workers/yahoo-chart`. Its public endpoint is `https://atlas-yahoo-chart.atlas-portfolio.workers.dev/api/yahoo-chart`. The Worker is not a Yahoo login or API key; it forwards a validated symbol for daily history. Origin restrictions and current verification status are in [Yahoo Finance setup](docs/YAHOO_FINANCE.md).

## Limitations

- This remains a non-commercial prototype. Anonymous sample checks do not mean every holding or historical range is covered.
- Cost basis is moving-average USD cost. FIFO and specific-lot accounting are not implemented.
- Clean US stock splits and reverse splits can be applied automatically from Yahoo data, at most once every 180 days per holding, or sooner when a fetched price jumps by a split ratio. Anything uncertain waits for confirmation. The manual form remains under Advanced. Other corporate actions are not.
- The only return benchmarks are IVV and QQQ.
- The browser control for importing market-price CSV is still deferred.
- Yahoo availability can vary by network. Deployment notes still treat in-app Yahoo QA on the hosted sites as pending.
- Market data and third-party site content are not licensed by this project's MIT license.

## Documentation

- [Privacy and local data](docs/PRIVACY.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Yahoo Finance setup](docs/YAHOO_FINANCE.md)
- [Performance metrics](docs/PERFORMANCE_METRICS.md)
- [Generic CSV transaction import](docs/CSV_IMPORT.md)
- [Market-price CSV](docs/MARKET_PRICE_CSV.md)
- [Stock splits](docs/STOCK_SPLITS.md)
- [Options](docs/OPTIONS.md)
- [Release check](docs/RELEASE_CHECK.md)
- [Project status](docs/PROJECT_STATUS.md)
- [Development plan](docs/DEVELOPMENT_PLAN.md) (Chinese)

## License

The project source is under the [MIT License](LICENSE). The self-hosted Inter font (`web/src/fonts/`) is under the [SIL Open Font License](web/src/fonts/OFL.txt) and is not part of the MIT grant. Third-party market data, FX rates, and external website content are not covered by either license.
