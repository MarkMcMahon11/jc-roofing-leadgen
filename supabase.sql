-- Run once in the Supabase SQL editor of this company's own project.
create table if not exists public.kv (
  key text primary key,
  value jsonb not null,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.kv enable row level security; -- no policies: only the server's secret key can read/write
