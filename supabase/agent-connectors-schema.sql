-- Connectors for the family bot (Claude on the home PC).
--
-- The bot does not use the connectors of anybody's Claude account. Every
-- service it may touch is connected here, from Profile or from a link the bot
-- sends, and the bot asks the platform for a short-lived token when it needs
-- one. Disconnecting a row here cuts the bot off from that service.
--
-- Tokens are encrypted by the app (AES-256-GCM, CONNECTOR_ENC_KEY) before they
-- reach this table. RLS is on with no policy at all: only the service role
-- (the API routes) can read or write it, same as google_drive_accounts.
--
-- Re-runnable.

create table if not exists public.agent_connectors (
  service text primary key,
  account text,
  scope text,
  access_token_enc text,
  refresh_token_enc text,
  expires_at timestamptz,
  client_id text,
  client_secret_enc text,
  client_redirect text,
  connected_by uuid references auth.users(id) on delete set null,
  connected_at timestamptz,
  last_used_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);

create table if not exists public.agent_oauth_states (
  state_hash text primary key,
  service text not null,
  user_id uuid references auth.users(id) on delete cascade,
  code_verifier text,
  redirect_uri text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.agent_connectors enable row level security;
alter table public.agent_oauth_states enable row level security;
