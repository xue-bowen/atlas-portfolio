# Options (release 1)

Atlas records **US-listed stock and ETF options settled in USD**: calls and puts,
long and short. This page describes what release 1 does and how it counts.

## Recording

**Add transaction → Option trade**

| Action | Cash | Position |
| --- | --- | --- |
| Buy to open | − contracts × 100 × premium − fee | long +contracts |
| Sell to open | + contracts × 100 × premium − fee | short +contracts |
| Sell to close | + contracts × 100 × premium − fee | long −contracts |
| Buy to close | − contracts × 100 × premium − fee | short −contracts |

The premium is entered per share, as quoted (1 contract at $1.20 is $120.00).
Fees are for the whole order. A contract is identified by underlying, expiration
date, strike, call/put and multiplier (100). Each contract has one net side:
close a short with **Buy to close**, not with a buy to open. Earlier trades can
be back-filled with their original dates.

**Add transaction → Option expiration / exercise / assignment** settles an open
contract:

- **Expired worthless**: on or after the expiration date; no cash moves.
- **Exercise** (you are long): a call buys 100 shares per contract at the strike;
  a put sells 100 held shares per contract at the strike.
- **Assignment** (you are short): a put buys shares at the strike; a call sells
  your shares at the strike.

Exercise and assignment may be recorded up to 3 days after expiration (broker
posting lag). Buying shares needs the USD cash; selling needs the shares —
Atlas has no margin and no short stock.

## Accounting

- Average cost per contract, like stocks. Closing part of a position releases
  that share of the cost (long) or credit (short).
- Realized option P/L = proceeds − cost (long) or credit − cost to close (short);
  a worthless expiry realizes the remaining cost or credit.
- **Exercise and assignment fold the premium into the shares** (US tax
  convention): the long-call premium is added to the share cost, the short-put
  premium is subtracted from it, and for put exercise or call assignment the
  premium adjusts the sale proceeds. No separate option P/L is booked.
- Fees count in total fees. Premiums, exercise and assignment are internal
  portfolio activity, never deposits or withdrawals.

## Valuation

Long contracts are assets; short contracts are **liabilities** shown as
negative values. Total portfolio value = cash + stocks + long option value −
short option liability. There is **no margin model**. Short positions get an
informational label: **Covered** (short calls with the shares),
**Cash-secured** (short puts with USD cash for strike × 100), **Partly …**, or
**Naked**. Shares and cash are counted once, earliest expiry first.

Each open contract uses one mark per share, labelled in the table:

1. after expiration: intrinsic value from the underlying close — record the
   expiration, exercise or assignment;
2. otherwise the newer of your latest **manual mark** and your latest **trade
   price** for the contract (manual wins on the same date), raised to intrinsic
   value when it is below it;
3. **intrinsic value** (estimate, no time value) when neither exists;
4. no mark: the option, and so the total, is **unavailable** — never zero.

Intrinsic value needs a security profile for the underlying. Enter manual marks
from **Open option positions → Enter mark**; they are kept in their own browser
database (`atlas-portfolio-option-marks`), which is only created once the
ledger has an option event. The same ladder is used for historical NAV, TWR and
the growth charts. Automatic option prices are planned for a later release.

## Backups

- A ledger **without** option events exports **schema v3**, exactly as before.
- Once an option event exists, the backup is **schema v4**: the same fields plus
  option events in `ledger` and `optionMarks` (manual marks of contracts in the
  ledger). **Import JSON backup** of a v4 file replaces the marks as well.
- v1–v3 backups load unchanged. A v1–v3 file that contains option events is
  rejected, because Atlas never writes one.

Older copies of the app cannot read a ledger with option events; reload the page
to get the current version. Nothing is overwritten.

## CSV

See [CSV import](CSV_IMPORT.md#options).

## Not in release 1

Index and other cash-settled options, adjusted or non-standard deliverables,
splits of an underlying while its contracts are open (rejected), strategy
grouping, automatic option prices and option-mark CSV import.
