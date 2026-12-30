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
  - "lib/connectDone.ts"
  - "lib/googleSignIn.ts"
  - "components/GoogleSignInCard.tsx"
  - "lib/serverAuth.ts"
  - "lib/userLabels.ts"
  - "lib/useAuthUser.ts"
---

# Profile, sign-in, Drive archive, bot connectors

## Profile screen

A settings list: the account card (nickname, email, Admin chip), then **one
card of rows** — Google sign-in, Receipt archive, Bot connectors, Car (admin
only) — each saying its current state and opening its own screen with a back
arrow. Open section is `/profile?s=google|archive|connectors|car` (old `#car-settings` still opens Car).
Version and Sign out sit underneath.

## Accounts

- Signup goes to `/onboarding` for a nickname; login does not. Owner labels
  prefer the nickname, fall back to email.
- `/api/users` (authenticated, not role-checked) lists everyone; client side via
  `loadUsers()`, `loadUserLabels()`, `labelFor()`.
- `profiles.role` cannot be self-promoted (update policy pins `role = 'user'`).
- "Continue with Google" is for existing accounts only (`lib/googleSignIn.ts`):
  a signed-in user links their Google account in Profile (row Google sign-in),
  stored by Google `sub` in `google_sign_in_links` (service role only); the
  login button signs in a linked one and turns any other away. Google never
  creates an account. Own OAuth flow on the existing client, through the
  already-registered `/api/google/callback` (state prefix `gsi_`, HMAC-signed,
  bound to an HttpOnly cookie, PKCE + nonce, id_token checked against Google's
  keys). The session: server `generateLink(magiclink)` → `#gsi=<token_hash>`
  on /login → browser `verifyOtp`, so it lands like a password login.
  Supabase's own Google provider is not used (its callback is not registered
  on the OAuth client).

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
A consent started from a bot link (state `agc_b.`, nobody signed in) ends on
the public `/connect/done` page (service name + fixed outcome, nothing from the
URL as text); one started from Profile (`agc_p.`) returns to Profile. The
credential forms (/connect/apple, icloud, groq) do the same by session.
