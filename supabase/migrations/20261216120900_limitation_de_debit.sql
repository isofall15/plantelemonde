-- Limitation de débit, utilisée par le serveur seul (Prompt 06).

create table if not exists public.rate_limits (
  key text primary key check (char_length(key) between 1 and 256),
  window_start timestamptz not null,
  counter integer not null check (counter >= 0),
  blocked_until timestamptz
);

create index if not exists rate_limits_window_start_idx on public.rate_limits (window_start);

alter table public.rate_limits enable row level security;

-- Aucune politique : ni les visiteurs ni les utilisateurs connectés n'y touchent.
revoke all on public.rate_limits from anon, authenticated;
grant select, insert, update, delete on public.rate_limits to service_role;

/**
 * Compte une tentative pour `key` et dit si elle est permise.
 *   max            : tentatives permises par fenêtre
 *   window_seconds : durée de la fenêtre
 *   block_seconds  : durée du blocage une fois `max` dépassé ; 0 = jusqu'à la fin de la fenêtre
 * La ligne est verrouillée le temps du calcul : des appels simultanés sont comptés un à un.
 */
create or replace function public.check_rate_limit(
  key text,
  max integer,
  window_seconds integer,
  block_seconds integer
)
returns table (allowed boolean, remaining integer, retry_after_seconds integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  p_key alias for $1;
  p_max alias for $2;
  p_window alias for $3;
  p_block alias for $4;
  entry public.rate_limits%rowtype;
  moment timestamptz;
  wait_until timestamptz;
begin
  if not coalesce(
    char_length(p_key) between 1 and 256
    and p_max between 1 and 1000000
    and p_window between 1 and 604800
    and p_block between 0 and 604800,
    false
  ) then
    raise exception 'check_rate_limit : paramètres invalides'
      using errcode = 'invalid_parameter_value';
  end if;

  insert into public.rate_limits as r (key, window_start, counter)
  values (p_key, clock_timestamp(), 0)
  on conflict do nothing;

  select * into entry from public.rate_limits r where r.key = p_key for update;
  -- L'heure est lue après le verrou : l'attente a pu durer.
  moment := clock_timestamp();

  if entry.blocked_until > moment then
    return query
      select false, 0, greatest(1, ceil(extract(epoch from entry.blocked_until - moment))::integer);
    return;
  end if;

  if entry.blocked_until is not null
     or entry.window_start + make_interval(secs => p_window) <= moment then
    entry.window_start := moment;
    entry.counter := 0;
    entry.blocked_until := null;
  end if;

  entry.counter := least(entry.counter + 1, p_max + 1);

  if entry.counter > p_max then
    if p_block > 0 then
      entry.blocked_until := moment + make_interval(secs => p_block);
      wait_until := entry.blocked_until;
    else
      wait_until := entry.window_start + make_interval(secs => p_window);
    end if;
  end if;

  update public.rate_limits r
     set window_start = entry.window_start,
         counter = entry.counter,
         blocked_until = entry.blocked_until
   where r.key = p_key;

  if entry.counter > p_max then
    return query
      select false, 0, greatest(1, ceil(extract(epoch from wait_until - moment))::integer);
  else
    return query select true, p_max - entry.counter, 0;
  end if;
end;
$$;

revoke all on function public.check_rate_limit(text, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer, integer) to service_role;
