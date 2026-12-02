-- Apply once to the existing PostgreSQL schema after migrations through 0009.
begin;

create table if not exists public.pages_auth_limits (
    key text primary key,
    attempts integer not null,
    expires_at timestamptz not null
);
create index if not exists pages_auth_limits_expiry on public.pages_auth_limits(expires_at);
alter table public.pages_auth_limits enable row level security;
revoke all on public.pages_auth_limits from public;
do $$
begin
    if exists (select 1 from pg_roles where rolname = 'anon') then
        revoke all on public.pages_auth_limits from anon;
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
        revoke all on public.pages_auth_limits from authenticated;
    end if;
end;
$$;

commit;
