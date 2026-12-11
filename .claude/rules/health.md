---
paths:
  - "app/health/**"
  - "components/health/**"
  - "lib/health.ts"
  - "types/health.ts"
  - "supabase/health-schema.sql"
---

# Health

Nearly every visit is one action: type this morning's weight. So there are no tabs.

- `TodayCard` is first: a number field (26px, `input-display`), Enter saves. Until
  today has a reading it is an input; afterwards it is the reading with its
  change. The trend row under it (sparkline + 4-week rate) opens `WeightDetail`.
- Two tiles, Goal and Body, open `GoalDetail` / `BodyDetail` with a back arrow
  (`DetailHeader` in the title slot). Charts, history, deletes, height, birth date
  and the goal editor live there. No third tile.
- `＋` opens `LogSheet` (date, weight, body fat, five tape measurements behind
  one more line).
- The person is an avatar in the `＋` row (`PersonMenu`): opens a list of everyone
  with a tick; never a silent swap; hidden when there is one account; the reading
  names the person when it is someone else's.
- Data: `health_entries`, one row per person per day (unique
  `(person_id, recorded_on)`); `health_profiles` holds height, birth date, goal
  weight, target date. `person_id` is whose body; `logged_by` is who typed it.
- `weeklyRate()` is a least-squares slope over 28 days, never first-minus-last.
  `projectedGoalDate()` returns null unless weight is actually falling (shows `—`).
- An empty field means "not measured" (`numberOrNull()`), never 0.
- Deleting a weigh-in asks first (`ConfirmDialog`).
