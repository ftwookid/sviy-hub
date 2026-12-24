---
paths:
  - "app/cars/**"
  - "components/cars/**"
  - "lib/cars.ts"
  - "types/cars.ts"
  - "supabase/cars-schema.sql"
---

# Cars

Ivan, Dec 23, 2026: the car log lives here, not in a Google Sheet; a dashboard
that stores the data, structured so observations, service and the rest never mix.

- Four kinds of record, separate tables, never one table with a "type":
  `car_observations` (what we noticed: dash warning / symptom / scanned codes,
  status Open → Watching → Resolved, `visit_id` = the visit that dealt with it),
  `car_visits` (what a shop did: one row per visit/invoice, `work[]` lines,
  `services[]` maintenance keys, cost, invoice link), `car_readings` (numbers
  measured at a visit: pads %, tread), `car_documents` (title, registration,
  insurance, reports, with `expires_on`).
- Odometer is never typed: the highest mileage on any record.
- Maintenance due = last visit covering the key + `cars.service_intervals`
  (miles and/or months, whichever first). Soon = ≤1,000 mi or ≤30 days.
- Spend counts visits while owned (on/after `purchased_on`'s month). Per 1,000 mi
  needs purchase mileage (or the first visit's) and ≥500 mi.
- A car with `in_business` feeds its visits into Mileage's "Spent on the car";
  the Profile ledger no longer offers Maintenance/Repair (no double entry).
- Overview: strip (odometer, spent this year, open) + "Needs attention" (open and
  watching observations, maintenance overdue/soon, papers expiring ≤60 days or
  lapsed ≤30) in one card; four tiles open Noticed / Service / Maintenance /
  Car & papers, each with a back header. One + menu names the three kinds.
- Forms are bottom sheets with Save/Delete in the header (keyboard rule).
- The bot logs dashboard photos as observations and invoices as visits
  (`ops/crm-playbook.md` → Cars); files themselves stay in Drive, rows link them.
