---
paths:
  - "app/mileage/**"
  - "app/car/**"
  - "components/Mileage*.tsx"
  - "components/VehicleSettingsCard.tsx"
  - "lib/mileage*.ts"
  - "lib/vehicle.ts"
  - "types/mileage.ts"
  - "types/vehicle.ts"
  - "supabase/mileage-schema.sql"
  - "supabase/vehicle-schema.sql"
---

# Mileage and the car

- Two containers: the driving, then the car.
- Driving: a strip (miles, deduction, average drive); bars over the period (daily
  in a month, monthly otherwise) with miles **and** dollars on every bar — no
  toggle; "By weekday" as seven rows (day, bar, miles, dollars, busiest dark).
- The car is measured since `CAR_EPOCH` (1 Jan 2026), not the selected period, and
  across **every** driver's trips — shared costs meet shared miles. Deducted ·
  Spent on the car · balance (red "Out of pocket" / green "Left over") with a
  breakdown line; a bar of spend inside deduction; cost per mile over 12 months.
- Fuel = miles ÷ mpg × pump price; hand-logged Fuel rows stay in the ledger but
  are excluded from the total. `CarEconomics` exposes no net "kept per mile"
  figure (the IRS rate is a deduction, not income).
- `vehicle_profiles` is a singleton (most recently updated row), edited in place.
- Car data is entered in Profile (`VehicleSettingsCard`, admin only); Mileage
  links there (`/profile?s=car`) for admins and names Profile for others.
- Service and repairs come from Cars: visits of every `cars.in_business` car join
  the cost ledger (Maintenance → Maintenance, Accessory → Other, else Repair).
  The Profile ledger keeps fuel, insurance, registration, payment, other.
  "Service log" links to /cars.
- Imported months: one compact row each (month, owner, trips, miles, deduction,
  YTD) behind a disclosure; expanding lists versions with CSV, Owner, Delete.
  Deleting cascades to trips and promotes the newest survivor if it was live.
- Gone on purpose: prose verdicts, a table of individual drives,
  repairs-vs-last-year, replacement price comparison, "vs previous" on imports.
- Debt: delete/restore/reassign an import still use `window.confirm` — move to
  `ConfirmDialog` when touching them.
