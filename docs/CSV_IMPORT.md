# Generic CSV transaction import

Use **Settings → Merge transactions → Choose JSON or CSV batch** to preview a
CSV file before saving. Start an empty personal ledger first. Atlas keeps the
current ledger untouched until you select **Save merged transactions**. Back up
your browser ledger as JSON before importing a large history.

The CSV must be UTF-8 with a header row. The four columns `id`, `occurredAt`,
`accountId`, and `type` are required. Other columns may be omitted when the
selected transaction types do not use them. Fields may be quoted using standard
CSV double quotes. Dates use `YYYY-MM-DD`; monetary and quantity values are
plain numbers with a period as the decimal separator and no currency symbols.
Keep a stable, unique `id` from the source record or assign one in the CSV.
An existing identical ID is skipped; the same ID with different details is an
error. Two distinct transactions with the same date and amount need distinct
IDs. Rows may arrive out of date order, but same-day rows retain file order.

| `type` | Additional required columns |
| --- | --- |
| `CNY_DEPOSIT`, `CNY_WITHDRAWAL` | `amountCny` |
| `USD_DEPOSIT`, `USD_WITHDRAWAL` | `amountUsd` |
| `FX_TO_USD`, `FX_TO_CNY` | `amountCny`, `amountUsd` |
| `BUY`, `SELL` | `symbol`, `quantity`, `priceUsd`, `feeUsd` |
| `STOCK_SPLIT` | `symbol`, `newShares`, `oldShares` (different positive whole numbers) |
| `DIVIDEND` | `symbol`, `grossAmountUsd`, `withholdingTaxUsd` |
| `INTEREST` | `currency` (`CNY`, `HKD`, or `USD`), `amount` |
| `FEE` | `amountUsd`, `category` (`COMMISSION`, `ADR_FEE`, or `OTHER`) |
| `IN_KIND_CONTRIBUTION` | `symbol`, `quantity`, `priceUsd`, `source` (`CASHBACK_REWARD`), `currency` (`USD`) |
| `OPTION_TRADE` | contract, `action`, `contracts`, `premiumUsd`, `feeUsd` |
| `OPTION_EXPIRATION` | contract, `contracts` |
| `OPTION_EXERCISE`, `OPTION_ASSIGNMENT` | contract, `contracts`, `feeUsd` |

Column names and `type` values are English identifiers in every interface language; the
Chinese UI does not change them.

`note` is optional for every type. These are all supported column names:
`id`, `occurredAt`, `accountId`, `type`, `amountCny`, `amountUsd`, `symbol`,
`quantity`, `priceUsd`, `feeUsd`, `grossAmountUsd`, `withholdingTaxUsd`,
`currency`, `amount`, `category`, `source`, `note`, `newShares`, `oldShares`, and for options
`action`, `occSymbol`, `underlying`, `expiry`, `strike`, `right`, `multiplier`,
`contracts`, `premiumUsd`. Atlas also accepts the
legacy `INTEREST` form with `amountUsd` instead of `currency` and `amount`.
Split rows must precede the security's trades on the effective date; the
position must already be held. See [split rules and examples](STOCK_SPLITS.md).

Anonymous example:

```csv
id,occurredAt,accountId,type,amountCny,amountUsd,symbol,quantity,priceUsd,feeUsd,note
example-deposit,2026-01-02,personal-main,CNY_DEPOSIT,1000,,,,,,Initial funding
example-usd,2026-01-02,personal-main,USD_DEPOSIT,,500,,,,Overseas USD funding
example-fx,2026-01-03,personal-main,FX_TO_USD,700,100,,,,,"Example conversion, including bank spread"
example-buy,2026-01-03,personal-main,BUY,,,IVV,1,80,0.5,Example purchase
```

This example is anonymous and illustrative; it is not a current market price.
The combined current ledger and CSV must form a valid chronological timeline:
cash and holdings cannot go negative at an earlier date just because funds or
shares arrive later. The preview shows added/skipped counts, projected cash,
and the first ten new events. This merge only adds ledger events; it leaves
security profiles unchanged. Use **Import JSON backup** for complete replacement
and profile restoration.

## Options

An option row identifies the contract either with `occSymbol`
(e.g. `XYZ261218P00050000`) or with `underlying`, `expiry` (`YYYY-MM-DD`),
`strike` and `right` (`CALL`/`PUT` or `C`/`P`). Both may be given if they agree.
`multiplier` defaults to 100. `action` is `BUY_TO_OPEN`, `SELL_TO_OPEN`,
`BUY_TO_CLOSE` or `SELL_TO_CLOSE`; `premiumUsd` is per share; `contracts` is a
positive whole number. See [options](OPTIONS.md) for the rules.

```csv
id,occurredAt,accountId,type,action,occSymbol,contracts,premiumUsd,feeUsd,note
o1,2026-11-02,personal-main,OPTION_TRADE,SELL_TO_OPEN,XYZ261218P00050000,1,1.20,0.65,Fictional
o2,2026-12-18,personal-main,OPTION_ASSIGNMENT,,XYZ261218P00050000,1,,0,Fictional
```
