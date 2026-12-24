# Sviy Hub

A private family CRM and business tracker for a small pet-care business, used by
two people (Ivan, admin, and Yana) mostly on a phone. Sections: Taxes
(transactions, mileage, reports), Finances (the household month), Clients
(incl. house sitting), Health, Cars (the family's cars: what we noticed,
service visits, maintenance, papers), Profile. Stack: Next.js 14 App Router, TypeScript,
Tailwind, Supabase (Auth, Postgres, Storage), lucide-react, Google Maps/Places.
Live at https://sviy-hub.vercel.app.

Look: calm, warm, premium — off-white backgrounds, warm gold accents, generous
whitespace, rounded corners, soft shadows, comfortable tap targets.

Rules for a specific area live in `.claude/rules/` and load automatically when a
file of that area is read or edited (ui, finances, taxes, mileage, clients,
health, cars, profile). The full old notes, with every decision's history, are in
`git show 6e11a03:CLAUDE.md` — read them only when the reason behind a rule matters.

## One branch: `main` is production

- Every change is committed to `main` and pushed; the push deploys production.
  No staging, no previews, no other branches — ever, even if a remote harness
  hands you a `claude/...` branch name.
- Hooks enforce it (`core.hooksPath=.githooks`, set by `npm`'s `prepare`):
  `pre-commit` bumps the patch in `version.json` and stages it, `post-commit`
  pushes `main` (and carries a stray branch's commit over), `pre-push` refuses
  any ref but `main`.
- Other Telegram topics may be working in this repo at the same moment: `git add`
  only your own files, never reset/checkout/stash what you did not change, and
  on a rejected push pull with rebase and push again.
- Anything risky to real data (destructive migration, deleting rows) needs Ivan's
  or Yana's word first.

## Done means the production build is green

A push is not done. After every push, find the production deployment for that
commit and wait until it leaves BUILDING:

- On this PC: `vercel ls sviy-hub --scope team_yYLqMCrISJRZ6BjLacL1awG8`, then
  `vercel inspect <url>` (and `--logs` on failure). Where the Vercel MCP tools
  exist, `list_deployments` / `get_deployment_build_logs` do the same.
- READY → say what was deployed. ERROR → read the build log, fix, push, wait
  again; a red build is unfinished work. Cannot confirm → say the commit is
  pushed and the build is unconfirmed; never assume it passed.
- team `team_yYLqMCrISJRZ6BjLacL1awG8`, project `prj_oOoAUjYyrxWpESuaQqgMWm9IohR5`.
- No Vercel login in front of the app (`ssoProtection: null`); Supabase sign-in
  is the only gate. Do not turn Vercel Authentication back on.

Before committing: `npm run typecheck`, `npm run lint`, `npm run build`. They are
the floor, not the check — any UI change is also rendered and measured (see
`.claude/rules/ui.md`). Never ask Ivan to check whether it looks right.

## Versioning

`version.json` is `major.feature.patch`. Major: app-wide structural change (new
sidebar section, navigation model). Feature: a substantial new feature inside a
section. Patch: fixes, polish, copy. On a major/feature bump reset patch so the
committed version lands at `.1` — remember the pre-commit hook adds 1 to patch.
Report the version at the end of a finished task.

## Data and access

- Shared books: everyone signed in sees and edits everything. `user_id` on a row
  means "who logged it", never permission. `profiles.role` (`isAdmin`) only
  governs the Admin chip and Drive account settings.
- New tables: `user_id uuid references auth.users(id) on delete cascade`, and
  `create policy "Shared workspace" on <t> for all to authenticated using (true) with check (true);`
- `google_drive_accounts` and `agent_connectors` have no client policy — service
  role only (they hold tokens).
- Data requests (add/pause a client, record an expense…) are written straight to
  Supabase following `C:\Claude\Sviy Hub\ops\crm-playbook.md` — no code, no deploy.
- Read stored categories through `normalizeCategory()` (`lib/categories.ts`);
  never compare a raw `category` string.
- An unrun migration must show a notice, never a broken page; PostgREST reports a
  missing table as `PGRST205` before Postgres's `42P01` — check both.
- Storage buckets `receipts` and `pet-photos` exist (private).
- All schema files in `supabase/` were applied as of 2026-12-10 (checked against
  the live database).

## Migrations

Write the `.sql` into `supabase/` (re-runnable). If the bot can apply it itself
(Supabase MCP or service role) and it is not destructive, apply it and verify.
If a person has to run it, paste the **entire** SQL in a fenced block in the
reply — they work in the Supabase SQL editor and cannot open a file by path.
Never truncate or summarise it.

## Environment

`.env.local` (gitignored, never commit or print) holds every variable the app
reads; `.env.example` lists and explains them. Two that are easy to get wrong:
`GOOGLE_PICKER_API_KEY` must be a key with the Google Picker API enabled (the
Maps key is rejected), and `TRANSACTION_PARSER_MODEL` (default
`claude-haiku-4-5`) picks the statement-reading model. On this PC node and npm
are on PATH.

## Google Cloud and Vercel — Claude runs them, Ivan never clicks consoles

- Google Cloud project `project-3d21fc15-a1c6-4de3-ac4` is driven by
  `python3 scripts/gcp.py` (`status`, `whoami`, `budget`, `lock-key`, `quotas`,
  `cap`) as service account `claude-maps@…`. Its key is Vercel env
  `GCP_SA_KEY_B64` (development target, base64 JSON): decode it into
  `.gcp-key.json` (gitignored) to run the script.
- Set up: budget $5/month with alerts; the Maps key is limited to maps, geocoding
  and places APIs and to the production/project domains and localhost:3000;
  daily caps (map loads 1,000, geocoding 500, each Places method 500).
- If the map goes blank, check that billing is on for the project first.
- Rules for anything that calls Google: never create a map or call Places on
  mount if it can wait for sight or intent; fetch Place Details only for the
  chosen suggestion, never for a list; one session token per typed search.
- Anthropic is only called on an explicit upload (statement, proof sheet), never
  on page open.
