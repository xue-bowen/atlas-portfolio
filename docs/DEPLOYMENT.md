# Private trial and GitHub Pages release

## Current private trial

The owner-only Sites trial is live at
[Atlas Portfolio](https://atlas-portfolio.schneider200con.chatgpt.site).
Sign in with the owner's ChatGPT account. Visitors without access see the
platform sign-in gate; sharing has not been opened to friends or the public.
The GitHub repository is public at
https://github.com/xue-bowen/atlas-portfolio.
The public GitHub Pages site is live at
https://xue-bowen.github.io/atlas-portfolio/.

Site identity is recorded in `.openai/hosting.json`. The first deployment used
Sites source commit `b4999d62d0942a821550e224add37e5cd697a9a0` and saved version
`appgprj_6b0411e40de8819185b0bd635313039c~appgver_73cf1d90eca08191a7976265d5ff393a`.
The native deployment returned `succeeded` on 2026-11-23. A browser visit
confirmed the sign-in gate; authenticated hosted-app behavior still needs the
owner's trial. Local production builds passed the anonymous checks below.

The 2026-11-24 update builds this static site with the external Yahoo Worker
URL, preserving Eastmoney fallback and Frankfurter FX. It has no cloud ledger.
The release packet contains only the hosting manifest, compiled HTML, JS,
CSS, and favicon. It excludes ledger databases,
exports, example backup files, credentials, and Git history.

To prepare another Sites release from the repository root:

```bash
npm run build --prefix web -- --outDir ../dist
```

To include the configured Worker in the private Sites build, from the root:

```powershell
$env:VITE_YAHOO_BRIDGE_URL = 'https://atlas-yahoo-chart.atlas-portfolio.workers.dev/api/yahoo-chart'
npm run build --prefix web -- --outDir ../dist
Remove-Item Env:VITE_YAHOO_BRIDGE_URL
```

The successful 2026-11-24 deployment uses Sites source commit
`c27fa4ed2b42c1c3d052ac4228359b8fc741ae74`, saved version
`appgprj_6b0411e40de8819185b0bd635313039c~appgver_048bfdc19dcc8191a130d17a34c61281`,
and deployment `appgdep_6b047681ce2c819180628149e785a16c`.
The packet was checked to contain the configured public endpoint and only
the manifest plus four frontend assets. Native publication returned succeeded;
authenticated live-page behavior was not verified in this session because
browser control was unavailable. Access remains owner-only. No public Pages
workflow was dispatched in that session. On 2026-11-30 the owner confirmed
that making the GitHub repository public was intentional; that visibility
change is separate from Pages publication.

The root `dist/` is ignored. Use a fresh isolated staging checkout containing
only `.openai/hosting.json` and those compiled `dist/` assets. The official
Sites workflow helper owns its separate source Git repository and deployment
archive; never point that source helper at the local development
checkout. Preserve the Site ID and owner-only audience on subsequent updates.

## Public release and Pages

**Public Pages (updated 2026-11-30):** the GitHub repository is public at
https://github.com/xue-bowen/atlas-portfolio. The same day, the owner cleared
the previous publication hold and authorized the first public Pages site.
GitHub Pages is enabled with GitHub Actions as the source. The manual
workflow "Deploy Atlas Portfolio to GitHub Pages" succeeded on `main` at
commit `0362cca` (run
https://github.com/xue-bowen/atlas-portfolio/actions/runs/46389326557),
with `VITE_YAHOO_BRIDGE_URL` set to
`https://atlas-yahoo-chart.atlas-portfolio.workers.dev/api/yahoo-chart`.
The live site is https://xue-bowen.github.io/atlas-portfolio/. Pushes still
do not deploy; later updates still require a manual dispatch. The Yahoo
adapter, local bridge, and optional Cloudflare Worker are implemented.
Yahoo has returned 403 or timed out on this network; availability may
change with IP, request identity, and upstream decisions. Eastmoney
ordinary closes and automatic adjusted IVV/QQQ comparisons now work in the
tested production-browser sample without a backend. The representative
holdings and export/restore checks also pass on the Pages production path;
see [repeatable release check](RELEASE_CHECK.md). In-app Yahoo QA on the
hosted sites is still pending. Manual share splits are now supported and
verified across actual historical prices; other corporate actions remain
explicit limits. The CSV browser control remains deferred.

The website build is static. No ledger or backup file is part of the build:
the browser starts with anonymous demo data until a user creates a local
personal ledger. The published project URL is
`https://xue-bowen.github.io/atlas-portfolio/`.

The default `xue-bowen.github.io` host shares a browser storage origin across
all project paths under that host. Check whether other Pages projects on that
host are trusted before using a personal ledger there; a dedicated domain gives
Atlas its own storage boundary.

The workflow in `.github/workflows/pages.yml` uses **manual dispatch only**.
Pushing code cannot deploy it. It builds `web` with the `/atlas-portfolio/`
base path, runs tests and lint, then uploads `web/dist` to GitHub Pages.

The first public deployment used these steps, which remain the checklist for later updates:

1. Clear the market-data gate: verify complete current/historical holdings and
   FX coverage, and dividend/split-adjusted IVV/QQQ comparisons with anonymous
   live-data checks. Missing or unavailable benchmarks do not clear this gate.
   Confirm repository contents, Git history, MIT license, dependency audit,
   and third-party terms are acceptable for public release. Recheck the current
   terms at release time. The source-code MIT license does not license data.
2. The repository is already public, and GitHub Pages is already enabled
   with GitHub Actions as the source. The first public site was published
   after an explicit owner decision on 2026-11-30.
3. In repository **Settings → Pages**, the source remains **GitHub Actions**.
4. In **Actions → Deploy Atlas Portfolio to GitHub Pages**, run the workflow
   from `main` for each later update. Confirm the deployment URL reported by the job.
5. Open the site in a clean desktop browser and a clean phone-sized browser,
   enter only anonymous records, test backup/restore, refresh, and check the
   console and layout. Use [the release fixture and reconciliation rules](RELEASE_CHECK.md).
   Do not import a real personal ledger into that test.

Local production-path smoke test from `web`:

```bash
npm ci
npm test
npm run lint
npm run build:pages
npm run preview -- --base=/atlas-portfolio/ --host 127.0.0.1 --port 5266 --strictPort
```

Open `http://127.0.0.1:5266/atlas-portfolio/`. This is a disposable local
origin and will not access the separate ledger at `127.0.0.1:5224`.

## Optional Yahoo Worker

From `workers/yahoo-chart`, using Wrangler 4.166.0 (the checked version):

```powershell
npx --yes wrangler@4.166.0 deploy --dry-run
npx --yes wrangler@4.166.0 login
npx --yes wrangler@4.166.0 deploy
```

Configure the ordinary `ALLOWED_ORIGINS` variable in `wrangler.toml` before
deploying. The supplied origins include Pages and the existing private Sites
trial. Local HTTP localhost/127.0.0.1 ports are also allowed by the handler.
Optionally set `SYMBOL_ALLOWLIST`; otherwise any valid US symbol is accepted.
The `YAHOO_RATE_LIMIT` binding is configured at 30 requests/minute per IP per
Cloudflare location. Change namespace ID 1001 if it conflicts with another
Worker on the account. The bridge needs no Yahoo login, key, or secret.
Wrangler deployment needs the owner's Cloudflare login or an appropriately
scoped CI `CLOUDFLARE_API_TOKEN`; never put a token in source or browser env.

After Wrangler reports the actual workers.dev URL:

1. Set GitHub repository **Settings → Secrets and variables → Actions →
   Variables** `VITE_YAHOO_BRIDGE_URL` to its full
   `https://<name>.<account>.workers.dev/api/yahoo-chart` URL.
2. Manually dispatch the existing Pages workflow on `main` to publish a new
   build. Pushes still do not deploy. The first public deployment was
   dispatched on 2026-11-30. For the private Sites
   trial, supply the same variable to its separate static build and deploy
   through the existing private Sites process, preserving its audience.
3. On an isolated origin with anonymous records, check desktop and narrow
   layouts, actual source labels, completed holdings closes, and both adjusted
   benchmarks. With the bridge unavailable, verify Eastmoney fallback. Never
   test the real ledger on port 5224. Mock unit tests are not live Yahoo proof.

Unset the variable and rebuild to use only the existing static price path.
Publishing Worker code is separate from enabling it in an existing frontend.
Implementation and a dry run do not establish a deployed Worker URL or live
Yahoo coverage. See [bridge controls and retry policy](YAHOO_FINANCE.md).

`npm test`, `npm run lint`, and both web build commands also cover the Worker
tests, lint, and TypeScript checks; no second dependency installation is needed.

On 2026-11-23 Wrangler 4.166.0 dry-run bundled this Worker and its rate-limit
binding successfully. Wrangler whoami reported no authenticated account, so
the Worker has not been deployed and no production bridge URL is configured.
That is the historical pre-deployment observation; the update below supersedes
the pending Worker/Sites status.

On 2026-11-24 the owner supplied the deployed endpoint
`https://atlas-yahoo-chart.atlas-portfolio.workers.dev/api/yahoo-chart` and
reported successful full daily IVV responses and CORS for both the Pages and
Sites origins. The owner also reported setting the GitHub repository variable;
this session could not independently load GitHub settings. The separate Sites
build now contains that same endpoint and has been deployed privately.
Requests from this execution host, with allowed Origin headers, timed out
before any HTTP response both inside and outside the sandbox. This is not
evidence of an Origin rejection or a failed remote Worker. Hosted in-app Yahoo QA
and independent live verification of the Sites trial remain pending, and
remain the product gate for the hosted Yahoo path. The public Pages site
is already published.
