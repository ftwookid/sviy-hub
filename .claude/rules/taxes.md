---
paths:
  - "app/page.tsx"
  - "app/import/**"
  - "app/reports/**"
  - "app/api/statements/**"
  - "app/api/receipts/**"
  - "components/expenses/**"
  - "components/ReportTable.tsx"
  - "components/SectionTabs.tsx"
  - "components/CategoryTag.tsx"
  - "lib/statement*.ts"
  - "lib/proofSheet*.ts"
  - "lib/spreadsheet.ts"
  - "lib/anthropicJson.ts"
  - "lib/categories.ts"
  - "lib/paymentMethods.ts"
  - "lib/expense*.ts"
  - "lib/receipt*.ts"
  - "lib/bankTransactions.ts"
  - "types/expense.ts"
  - "types/statementImport.ts"
  - "types/proofSheet.ts"
  - "supabase/statement-import-schema.sql"
  - "supabase/payment-cards-schema.sql"
  - "supabase/expenses-schema.sql"
  - "supabase/category-migration.sql"
---

# Taxes — transactions, statement import, proof, reports

Section tabs (`SectionTabs`): Transactions `/` (+ `/import`), Mileage `/mileage`,
Reports `/reports`; all carry the `Taxes` title. `/car` redirects to `/mileage`.

## Categories

Nine, most-used first, in `EXPENSE_CATEGORIES` (`lib/categories.ts`). Always read
through `normalizeCategory()`; unknown values fall to Miscellaneous, never
dropped. Tag colours are fixed per category (distinct hues). `CategoryTag`
`fixedWidth` inside lists.

## Payment methods

`payment_cards`: nickname + owner only. An expense stores the **text** of the
method ("Cash" or a nickname), not a foreign key, so deleting a card never
rewrites history. `PaymentMethodPicker` offers Cash, saved cards (shared,
deduplicated by nickname) and always the current value. Adding is inline;
removing sits behind the pencil with no confirmation.

## Receipts and proof

- `QuickReceiptButton` on rows with Missing proof (not Waived): upload, point the
  expense at it, archive to Drive, clear `proof_waived`/`proof_note`; update the
  row in place (no `loadMonth()` skeleton flash).
- One receipt can prove many transactions, so `POST /api/receipts/discard`
  refuses while any expense still points at it.
- Proof sheets (Add → Prove many with one file): `/api/receipts/proof-sheet`
  writes nothing, returns proposed matches; confirming uploads once, attaches to
  ticked rows, archives under the month of its charges.
- Spreadsheets never pass numbers through a model: `lib/spreadsheet.ts` reads the
  grid (no dependency), the model only names columns (`mapSheetColumns`),
  `linesFromGrid()` reads values. The amount is the line's grand total. PDFs are
  transcribed (`transcribeProofPdf`).
- `matchProofLines`: amount to the cent, date from 2 days before to 6 after,
  only transactions with no receipt, ranked by date distance and claimed
  one-to-one, across everyone's rows. No model decides a match; every match can
  be unticked.

## Statement import (`/import`)

- `/api/statements/parse` (nodejs runtime, `maxDuration = 300`): two
  schema-pinned model passes — extract, then audit (audit wins).
  `reconcile()` compares the debit sum with the statement's printed total and
  shows match / mismatch / nothing to check — never assumed.
- Rows live in `statement_import_rows`; every edit persists on change. Each row
  is Include / Flag / Not business, all fields editable, invoice attachable.
- Credits pre-set to Not business. `refundPairIndexes()`: same amount + same
  merchant fingerprint within 120 days, each charge claimed once → both Not
  business with a note. Credits and refund pairs sit in an open, collapsible
  "Set aside" section, grouped by what a row is (not its current decision); a
  pair renders as one tinted block.
- Every category edit (chip, dropdown, bulk) offers to apply to similar rows
  (`similarCandidates()`: excludes targets and already-imported rows, compares
  normalised categories). Same offer on the Expenses list; not in
  `ExpenseSlideOver`.
- Low-confidence rows show a warning icon. `Add one` adds a Manual row (never
  writes merchant rules).
- Import is blocked while an Included row lacks date, merchant, amount or
  category. Flagged rows are never written; the import stays `Review` until none
  are flagged. Imported rows show `In your books`, no delete, skipped by bulk.
  After a full import, land on the month most rows fall in (`inferPeriodMonth`).
- Merchant memory: `merchant_rules` keyed on `merchantMatchKey()` alone (shared);
  next import pre-fills and marks `auto_applied` (sparkle). Flagged rows write no rule.

## Reports

A headline: spent + mileage deduction for the year. Monthly bars stacked (spent
gold, driven sand). Mileage read from the active uploads.
