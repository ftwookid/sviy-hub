---
paths:
  - "app/finances/**"
  - "components/finances/**"
  - "lib/finance*.ts"
  - "lib/utilit*.ts"
  - "types/finance.ts"
  - "types/utility.ts"
  - "supabase/finance*.sql"
  - "supabase/utilities-schema.sql"
---

# Finances — the household month

The question: did more come in than went out, how much of the month is promised
before it starts, and which commitment is worth killing.

## Scope (the decision everything hangs on)

- Only **recurring commitments**: paycheck, rent, tax withheld, insurance, loans,
  subscriptions, standing transfers to savings. Restaurants, trips, one-off
  purchases have nowhere to go — do not add one.
- No business figure on this page: not the mileage deduction (not cash) and not
  business spending (that is Reports). Deductions here = money taken out of a
  paycheck before it lands (insurance, repayments), typed like any other bucket.
- Blocks, always in this order (`FINANCE_BUCKETS`): Gross Income, Tax Withheld,
  Deductions, Needs, Subscriptions, Debt, Investments & Savings. Subscriptions is
  its own block on purpose: it is the part a household can actually cut.
- Everything in `lib/finances.ts`, `financeHistory.ts`, `financeHomes.ts`,
  `financeEntries.ts`, `utilities.ts` is a pure function of loaded rows. Keep it so.

## Three kinds of number

**Typed standing figures** — `finance_lines` + dated `finance_line_rates`:
- One rate row per change, `effective_from` inclusive, optional `effective_to`
  inclusive (null = still running). Amounts are always positive; direction comes
  from the bucket.
- A rate stores `entered_amount`, `cadence` (Weekly, Bi-weekly, Semi-monthly,
  Monthly, Quarterly, Annual) and `monthly_amount` (the derived average).
- **A month is the payments that actually land in it**: `occurrencesInMonth()`
  generates real dates from the anchor, `amountForMonth()` adds them, each payment
  at the rate in force on its day (no blending). Fortnightly pays 3 times in two
  months a year; the row says so ("3 payments · $X every 2 weeks").
- The anchor is the line's first rate date. A raise keeps the anchor; a cadence
  change re-anchors on its date. `scheduleSummary()` prints the rhythm in the
  editor because an earlier-dated change silently re-times the whole line.
- A run rate is `monthly_amount × 12`, never the month × 12. In the editor the
  monthly figure is tagged `avg`.
- Before the first rate a line reads "No amount set", never 0.
- A line ends with an end date, never deletion or a 0 amount. Ended lines drop
  from later months and read "Ends <date>" in the last one. An end date on a rate
  that is not the last one is a gap. Stop = `⊘` (edit form with end date
  pre-filled to today); Resume = `↺` clears it. Deleting a whole line asks first.
- `Ivan W2` is paid on Thursdays: `PAYDAY_WEEKDAY` + `snapToPayday()` on save and
  again on read (`manualRows`). Keyed by that label only; renaming turns it off.
  W2 and its withholding lines are anchored Thu 25 Dec 2025; Rent on 21 Sep 2021.
- Not built yet (do it when a quarterly bill or a 2025 backfill appears): an
  explicit anchor column instead of inferring it from the first rate's date.

**Linked figures** — read from their own tables, never editable here:
- Regular clients: priced per month at the terms in force on its last day
  (`clientIncomeByMonth` → `clientMonthlyNetIn`), counted only while
  `status_history` says they were active.
- House sitting: spread over the nights slept, so a stay across a month end pays
  into both; cancelled stays earn nothing.

**Metered bills (utilities)** — `utility_accounts` + `utility_bills` keyed
`(account_id, period_month)` (entering a month twice corrects it):
- `bucket` column, default Needs, out-buckets only.
- A month with no bill yet carries the average of the last 3 bills, marked `est`.
  Before the first bill: `—`, worth nothing.
- Run rate = 12-month average × 12. Bars run from zero, scaled across every bill
  of the account (not per year); a month with no bill draws no mark.
- The editor (`VariesEditor`) is one calendar year as a grid (3 across on a
  phone, 6 on desktop); tapping a cell opens the single amount field for it —
  the grid is the form. Year = arrows either side of a chip that opens a list of
  years with bill counts. Reachable range: always 10 years back (lower if older
  bills exist), forward to the later of the page's year and the newest bill.
  No range bound reads the clock — the page's month is "now".
- The three figures follow the browsed year (`2024 avg`, previous year, change %).
  No direction claimed off fewer than three bills.
- Deleting an account or a month's bill asks first, naming what goes.

## Money in & out — `/finances/manage`, the one place everything is typed

- Reached by the single `Manage` button. One list of both kinds, grouped by
  bucket in one card, one search field, master-detail (beside the list from
  `lg`, over it below with a back arrow). Nothing nested deeper than one level,
  no modals; adding is a mode of the detail column.
- First thing on screen, above search: chips for bills waiting
  (`pendingBills()`: oldest unbilled month within the last 3). Tapping opens that
  account with that month lit and focused. Not rendered when empty.
- The one question when adding: "is the amount the same every month?" — fixed =
  `finance_lines`, varies = `utility_accounts`. A varies account takes no amount
  on creation.
- Both editors open on the answer (current amount, cadence, start, schedule
  sentence / the three trend figures), with name and bucket at the top (moving a
  line: `moveFinanceLine`, `updateUtilityAccount`).
- One form per editor: `RateForm` both adds a change and corrects one
  (`updateFinanceRate` patches by id, date editable). Delete lives inside the
  edit state, never on the read row.
- Buttons above fields everywhere (`FormHeader`).
- Addresses (`HomesSection`) sit at the end: last row on a phone, the detail
  column's resting state on desktop.

## The month page

- `MonthPicker` (variant `panel`) top of the right column; a picker label opens a
  real year/month grid, arrows stay beside the label in a fixed 196px box.
  `MonthSummary` is three peer figures at one size (net, in, out); net is green
  in surplus, red in deficit ("Left over"/"Short"). Both header cards fixed 60px.
- Two cards, `Money in` and `Money out`, each split by `border-t` into blocks in
  bucket order, lines biggest first inside a block.
- Ramp: card title and total 17px semibold; block heading 15px semibold on a
  full-strength `bg-subtle` band; line 13px regular secondary.
- A block's total closes it (`SectionTotal`): same right edge as its lines,
  full-weight rule, untinted, with the share of income. `ROW_END_SLOT` keeps one
  right edge for every figure in a card. Empty block: one `—` row, no total.
  `Money in`'s single block shows no total of its own.
- A line is name, figure, chevron — nothing else. Tapping a line, a block band
  (44px) or a card head opens `DetailSheet`; three levels, one kind of control.
  A block's sheet carries an eyebrow (`IN MONEY OUT`).
- Rejected, do not bring back: bars under lines (read as progress bars, small
  lines invisible), the committed/left-over meter, per-block scaled bars, a bar
  column, row background fills, a donut, sorting blocks by size, one merged list
  of all lines, totals in block headings, the `ⓘ` peek panel, expanding a row in
  place. Colour never carries magnitude — the block palette fails colour-blind
  checks; each chart is one hue (`OUT_INK`).
- Layout: two real grid rows; breakdown capped at 460px, `YearList` takes the
  rest; `minmax(0, …)` on the phone column too, or a long name widens the page.
- `YearList` ("Left over · <year>"): a figure against every month; on a phone two
  columns filled downwards (`grid-flow-col`, six rows), one rail on desktop.

## DetailSheet and the timeline

- Panel, not a route: full screen on a phone, 600px dialog on desktop. Computed
  on tap (`lib/financeHistory.ts`), not per row.
- Stats: `12-mo avg`, `Change` (last 12 vs the 12 before; tone follows the block —
  red when a cost rises, green when income does), `A year` (a line's own rate ×
  12; linked rows, blocks and sides use 12-mo avg × 12). Stats do not change
  with the range.
- `This month` = `lineDetail()` and must say only what the row cannot; utilities
  have none.
- The timeline plots the same measure the row prints. A line alone: only real
  readings (no estimate), part-months at either end trimmed (unless that leaves
  < 2 points), months it did not exist are absent; genuine zero stays.
- A block = sum of members read from the sources (not the visible rows); a member
  is 0 before it existed; utilities inside a block carry the month's estimate;
  no part-month trim inside a sum — the block drops its opening month when every
  member starts part way. House sitting is loaded per year and pulls the block's
  start forward unless worth nothing.
- `HistoryChart` is turned on its side: one row per month (oldest on top), month,
  a dot across a track by value, exact figure; polyline through the dots,
  stretched by a block wrapper (an `<svg>` with `width:auto` falls back to 300px).
  Current month tinted. A hairline leader across each row. A faint rule at the
  average of months in view; dot and figure toned by side (at average counts as
  under; flipped for money in). Never thin or stagger labels — that made $114
  sit above $121.
- Ranges: `12 months` (default), `By home`, `All time` — compact 44px pills at
  the block's top right.
- `By home`: `finance_homes`, one row per address with `moved_in` only; a home
  runs until the next starts; joined to nothing (attributed by date). Shows each
  home newest first with months, average per month, and % vs the previous home —
  figures, not bars — then the line with the move as a break. Months before the
  first home are dropped.
