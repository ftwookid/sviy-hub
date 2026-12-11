---
paths:
  - "app/clients/**"
  - "components/clients/**"
  - "components/Client*.tsx"
  - "components/HouseSitting*.tsx"
  - "components/AddressAutocomplete.tsx"
  - "lib/clients.ts"
  - "lib/clientTerms.ts"
  - "lib/houseSitting.ts"
  - "types/client.ts"
  - "types/houseSitting.ts"
  - "supabase/clients-schema.sql"
  - "supabase/house-sitting-schema.sql"
  - "supabase/price-history-payment-schema.sql"
---

# Clients and house sitting

## Navigation

- One row of view tabs: Performance / Customers / Sitting (full labels "Regular
  customers", "House Sitting" from `sm`; no icons below `sm`).
- Active / Paused / All is a chip in the page header (`ClientFilterMenu`,
  "Active 5 ⌄") that opens the list with counts and a tick. Not shown on House
  Sitting.
- Performance's analytics blocks live in one card, separated by a tinted header
  strip per block (not five cards, not a bare hairline).

## Terms are dated

- Terms = price per visit, payment method, visit days — all on one
  `price_history` row from its `effective_date`. A day is earned under the last
  row before it; null columns fall back to the client record.
- Readers: `clientTermsOn()`, `clientActiveOn()` (pauses from `status_history`),
  `clientPriceOn()`, `clientStartDate()`, `clientEarnedBetween()` (visit by
  visit, skipping paused days). Writer: `writeClientTerm()` only — on a client
  with no history it first writes the opening terms from the start date, then
  copies today's terms onto `clients`.
- The edit form never writes price/payment/days onto `clients` directly for an
  existing client: a change asks "New terms start on" in the confirmation.
- Visits are an estimate (days per week), not a record of worked weeks.

## Money rules

Payment methods Rover, Venmo, Cash. Cash is non-taxable; Rover applies a 20%
commission (`ROVER_COMMISSION_RATE` in `lib/clients.ts`).

## Client form and cards

- Required: name, address, at least one pet (each with name and type), payment
  method, price > 0, at least one visit day. Errors appear directly under the field.
- Pets start empty with an `Add pet` button; types Dog, Cat, Bird, Exotic;
  optional photo in the `pet-photos` bucket.
- Edit: `Update client` opens a confirmation listing each changed field (old →
  new), portalled to `body`; "No changes to update." when nothing changed. The
  original owner is preserved.
- Cards: paused ones muted; in All, active first then paused; delete icon only on
  paused cards; no hover lift (shadow deepens).
- Debt: deleting a client still uses `window.confirm` (`app/clients/page.tsx`).

## Address autocomplete and the map

- `AddressAutocomplete`: Places `AutocompleteSuggestion`, not restricted to
  street types; rows come straight from the suggestion; one session token until a
  row is picked; one Place Details call for the chosen row; 350ms debounce;
  never searches on form load, only after typing.
- `ClientMap`: one shared map per page session (`sharedMap`), created only when
  scrolled near (IntersectionObserver, 400px). The map draws first; each address
  is geocoded (Geocoder, then Places text search, 8s deadline each), cached in
  `localStorage`; addresses that fail are listed under the map with Google's status.

## House sitting

- `house_sittings` + `house_sitting_customers`. Week, month, year calendars are
  always a real `grid-cols-7`. Below `lg`: coloured dots (by payment method;
  cancelled = ringed grey) and a tap-to-open day sheet; from `lg`: text pills.
  The mobile tap overlay is an absolutely positioned `lg:hidden` button.
- `status` is Planned or Cancelled; inserts/updates never send it. Cancelled stays
  stay visible (grey, struck through, chip) and count for nothing; they can be
  restored. Delete is permanent. Both go through `ConfirmDialog`.
- Performance shows nights away this year (`nightsAwayInYear()`): counted night
  by night, check-out day at home, split into slept and still booked, every
  planned stay regardless of who logged it.
