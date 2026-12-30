-- "Continue with Google" for existing accounts only.
--
-- A signed-in user links their Google account in Profile; after that the
-- login page signs them in with it. Google never creates an account: a Google
-- account with no row here is turned away.
--
-- The link is keyed by Google's `sub` (stable, unlike the email). One Google
-- account per Sviy Hub user and one user per Google account.
--
-- RLS is on with no policy at all: only the service role (the API routes) can
-- read or write it, same as agent_connectors and google_drive_accounts.
--
-- Re-runnable.

create table if not exists public.google_sign_in_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  google_sub text not null unique,
  google_email text,
  linked_at timestamptz not null default now(),
  last_used_at timestamptz
);

alter table public.google_sign_in_links enable row level security;
