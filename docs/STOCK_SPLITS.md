# Stock splits and reverse splits

Use **Add transaction → Stock split / reverse split**. Enter the first trading
date on the new share basis, symbol, and the whole-number ratio of new shares
to old shares. A 10-for-1 split uses `newShares=10`, `oldShares=1`; a 1-for-10
reverse split uses `newShares=1`, `oldShares=10`.

The holding must already exist before that date. The entry changes quantity
and average cost while preserving total acquisition cost, cash, fees, and
realized P&L at that instant. It is not income or an external contribution.
Later sales allocate cost using the new quantity. The preview includes those
later transactions, so the *remaining* cost and realized P&L may change when
inserting a missing historical split.

Manual additions insert the split before existing records on its date without
changing their relative order. JSON/CSV imports retain their original same-day
order: put a split before that security's trades on the effective date. Invalid
ratios, missing holdings, duplicate symbol/date splits, and imports with the
split after same-day trades are rejected. Editing and deletion recalculate
the full timeline and cannot create a later oversell.

A price refresh can add a clean split for a mapped US holding. Record anything
the check leaves unconfirmed, and use ordinary, as-traded historical closes
for NAV. Adjusted closes
remain benchmark-only. Fractional holdings are retained after reverse splits;
cash paid instead of fractions, mergers, spin-offs, and symbol changes are
outside this first split flow. Do not model those using a made-up split.

## Automatic detection

`YahooFinanceDailyProvider.getSplits` reads `events.splits` from the same daily
response the price adapter already uses. The effective date is the event's
`date` field in America/New_York, not the object key. `detectMissingSplits`
compares those rows with the ledger and does not run during a price refresh.
The interface does not apply the result yet.

A row becomes an ordinary `STOCK_SPLIT` only when every check passes:

- The ratio reduces to a clean whole-number split: N-for-1 or 1-for-N with N
  from 2 through 100, or another small ratio such as 3-for-2 or 5-for-4
  (larger side at most 10). Rows such as 1281:1000, 104:100, and 1998:1000
  stay in `needsConfirmation`.
- The date is on or after the symbol's first ledger record and on or before
  the check date.
- The ledger does not already have a split for that symbol on that date.
  The same ratio within five days counts as already recorded, so a hand-entered
  announcement date is not applied twice. A different ratio in that window is
  a conflict and is not posted.
- The symbol has shares at that instant, and no open option on it. Open
  options are returned as a notice; the existing ledger rule still rejects
  the split.
- A trial posting leaves cash, fees, realized P&L, and total cost unchanged
  at that instant. Later sales may change remaining cost and realized P&L;
  that is the same result as entering the split by hand. Cash and fees across
  the whole ledger must also stay unchanged.
- Pre-split buys and sells match the as-traded close more closely than the
  split-adjusted price, and a trade on the split date is not still at the
  old price. A missing same-day close blocks auto-apply.

The event id is `auto-split-<SYMBOL>-<YYYY-MM-DD>`. The note is
`Auto-applied from Yahoo Finance split data on <check date>.` Hong Kong and
China A-shares are not detected.

Each held US symbol is checked at most once every 180 days. Refresh closing
prices does not start a check on its own; it follows that same gap. Settings
→ Check now is the only manual bypass. Symbols with no current shares are
not requested. When a quote download for this refresh is already in hand, the
split list is read from that chart instead of asking again. If those closes
jump by about a clean split of 3-for-2 or wider (for example 2×, 10×, or 1/10, within 8%)
after the previous check, that symbol is checked immediately. Looking for the
jump never starts a request. Clean splits are posted and listed in a banner
that can undo them. Undo remembers that symbol and date in this browser so
the same row is not posted again. Other rows, including an underlying that
still has an open option, stay in the notice until you apply or ignore them.
Settings holds the on/off switch (on by default), the last check time, and
the ignored list. Those values live in localStorage only. The manual form is
under Advanced on Add transaction.

## Storage and backup compatibility

New complete JSON backups use schema **3** and include split events and
security profiles. Raw event arrays and schema 1/2 backups remain importable.
Older Atlas versions reject schema 3 instead of silently losing split events.
The existing IndexedDB record container is unchanged; current balances and
history rebuild from its ledger events without resetting personal data.

CSV split rows use `type=STOCK_SPLIT`, `symbol`, `newShares`, and `oldShares`
in addition to the four common columns. See [CSV import](CSV_IMPORT.md).

## Anonymous live check

Restore [the pre-entry fixture](examples/anonymous-split-before-entry.json)
only on a disposable origin. Its account, amounts, trades, and fees are all
fictional. It deliberately omits the split so it can be added through the UI.

Enter NVDA, 2024-06-10, 10 new shares for 1 old share. NVIDIA's
[issuer announcement](https://investor.nvidia.com/news/press-release-details/2024/NVIDIA-Announces-Financial-Results-for-First-Quarter-Fiscal-2025/)
confirms that new-basis trading began on that date. With the fixture's later
one-share sale, the resulting holding must be **19 shares**, remaining cost
**USD 2,281.90**, average cost **USD 120.10**, realized P&L **USD 8.90**, USD cash
**7,727.00**, CNY cash **30,000.00**, and total fees **USD 3.00**.

On 2026-11-23, actual Eastmoney `fqt=0` closes were USD 1,208.88 on 2024-06-07,
121.79 on 2024-06-10, and 120.91 on 2024-06-11. The before/after quantity
change therefore pairs with the price basis change. The live browser check
produced CNY NAV 102,515.10 → 102,670.80 across those first two closes,
without a fictitious 90% loss, and loaded both adjusted benchmarks. These
amounts validate this anonymous sample; they are not a personal return claim.

The actual UI-exported [schema-v3 backup](examples/anonymous-split-backup.json)
restored all five events and the NVDA mapping on a separate clean root-path
origin. It recalculated the same 19 shares and historical result. The first
fixture deliberately uses schema 2 to check compatibility; use the schema-3
file when checking a complete split round trip.
