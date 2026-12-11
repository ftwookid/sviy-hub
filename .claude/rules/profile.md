---
paths:
  - "app/profile/**"
  - "app/onboarding/**"
  - "app/login/**"
  - "app/connect/**"
  - "app/api/google/**"
  - "app/api/connectors/**"
  - "app/api/agent/**"
  - "app/api/users/**"
  - "app/api/receipts/**"
  - "components/ConnectorsCard.tsx"
  - "components/expenses/DriveArchive*.tsx"
  - "lib/receiptArchive.ts"
  - "lib/googleDrive.ts"
  - "lib/googlePicker.ts"
  - "lib/useDriveConnection.ts"
  - "lib/agentConnectors.ts"
  - "lib/connectorCallback.ts"
  - "lib/serverAuth.ts"
  - "lib/userLabels.ts"
  - "lib/useAuthUser.ts"
---

# Profile, sign-in, Drive archive, bot connectors

## Profile screen

A settings list: the account card (nickname, email, Admin chip), then **one
card of rows** — Receipt archive, Bot connectors, Car (admin only) — each saying
its current state and opening its own screen with a back arrow. Open section is
`/profile?s=archive|connectors|car` (old `#car-settings` still opens Car).
Version and Sign out sit underneath.

## Accounts

- Signup goes to `/onboarding` for a nickname; login does not. Owner labels
  prefer the nickname, fall back to email.
- `/api/users` (authenticated, not role-checked) lists everyone; client side via
  `loadUsers()`, `loadUserLabels()`, `labelFor()`.
- `profiles.role` cannot be self-promoted (update policy pins `role = 'user'`).

## One Drive for everyone

- All receipts archive into the admin's connected Google account
  (`archiveAccountUserId()`), folder `<chosen>/<Year>/<MM Month>/<file>`,
  folders find-or-create by name.
- Connect / change folder / disconnect require `authenticateAdmin()`; status and
  Sync are open to everyone. Sync drains everyone's pending receipts.
- Lifecycle: saving a transaction archives its receipt (`/api/receipts/sync`
  with `receiptId`); moving its date to another month re-files (`/refile`);
  deleting, detaching or replacing retires it (`/discard`: Drive file trashed,
  Storage object removed, row deleted) — only on a successful save. Drive
  failures are non-fatal: recorded on `receipts.drive_error`, shown as
  "Waiting to archive".
- The Picker needs `GOOGLE_PICKER_API_KEY`; its app id comes from the OAuth
  client's project number (`drive.file` scope).

## Bot connectors

`agent_connectors` (encrypted, service role only), `lib/agentConnectors.ts`, the
`ConnectorsCard` in Profile. A new kind of service is added in
`lib/agentConnectors.ts`; never by connecting it to a Claude account.
