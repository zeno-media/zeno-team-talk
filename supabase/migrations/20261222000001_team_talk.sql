-- Zeno Team Talk: a five-minute podcast about the teams a fan picks.
-- The app creates episodes; the team-talk-worker Edge Function makes them.
-- Clients only READ through RLS. Every write goes through the server (service
-- role) after an ownership check.

create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;

create function app_private.team_talk_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------- fans
create table public.sports_fans (
  user_id           uuid primary key references auth.users (id) on delete cascade,
  -- What the hosts call them. Optional.
  listener_name     text check (char_length(listener_name) <= 24),
  -- The fan's own podcast in Zeno, made only when they turn their feed on.
  feed_state        text not null default 'off' check (feed_state in ('off', 'creating', 'on')),
  zeno_podcast_key  text unique,
  rss_url           text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (feed_state <> 'on' or zeno_podcast_key is not null)
);

alter table public.sports_fans enable row level security;

create policy "sports_fans: owner reads" on public.sports_fans
  for select to authenticated using (user_id = (select auth.uid()));

create trigger sports_fans_touch before update on public.sports_fans
  for each row execute function app_private.team_talk_touch();

-- ---------------------------------------------------------------- episodes
create type public.sports_episode_status as enum (
  'scouting',   -- fetching results, fixtures and headlines
  'writing',    -- writing the script
  'recording',  -- voicing it, one part at a time
  'ready',
  'failed'
);

create table public.sports_episodes (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null references public.sports_fans (user_id) on delete cascade,
  -- [{ key, league, leagueName, id, name, abbr, color, altColor }], in the fan's order
  teams             jsonb not null check (jsonb_typeof(teams) = 'array' and jsonb_array_length(teams) between 1 and 5),
  listener_name     text,
  status            public.sports_episode_status not null default 'scouting',
  -- The step to go back to on retry.
  failed_step       public.sports_episode_status,
  error             text,
  title             text,
  description       text,
  facts             jsonb,
  script            jsonb,
  parts_total       integer,
  -- [{ quarter, seconds, bytes }], one per recorded part
  parts             jsonb not null default '[]'::jsonb,
  audio_path        text,
  duration_seconds  numeric,
  -- Seconds at which each quarter starts, e.g. [0, 57, 140, 222]
  quarter_starts    jsonb,

  -- Worker bookkeeping: a claim that expires, so a stopped worker never blocks an episode.
  claimed_until     timestamptz,
  attempts          integer not null default 0,
  retries           integer not null default 0,

  -- The copy in the fan's Zeno podcast, when their feed is on.
  feed_status       text check (feed_status in ('queued', 'processing', 'published', 'failed')),
  feed_error        text,
  feed_started_at   timestamptz,
  zeno_episode_key  text,
  zeno_task_id      text,

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index sports_episodes_owner_idx on public.sports_episodes (owner_id, created_at desc);
create index sports_episodes_created_idx on public.sports_episodes (created_at);
create index sports_episodes_pending_idx on public.sports_episodes (created_at)
  where status in ('scouting', 'writing', 'recording') or feed_status in ('queued', 'processing');

alter table public.sports_episodes enable row level security;

create policy "sports_episodes: owner reads" on public.sports_episodes
  for select to authenticated using (owner_id = (select auth.uid()));

create trigger sports_episodes_touch before update on public.sports_episodes
  for each row execute function app_private.team_talk_touch();

-- ---------------------------------------------------------------- access
revoke all on public.sports_fans, public.sports_episodes from anon, authenticated;
grant select on public.sports_fans, public.sports_episodes to authenticated;
grant all on public.sports_fans, public.sports_episodes to service_role;

-- ---------------------------------------------------------------- audio
-- Private: the app hands out short-lived signed links after an ownership check.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sports-audio', 'sports-audio', false, 26214400, array['audio/mpeg'])
on conflict (id) do nothing;

-- ---------------------------------------------------------------- new episode
-- Every episode costs money, so the limits are checked and the row is added
-- under one lock: two quick clicks can't both get through.
create function public.create_sports_episode(
  p_owner uuid,
  p_teams jsonb,
  p_listener_name text,
  p_owner_daily_limit integer,
  p_app_daily_limit integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('create_sports_episode'));

  if exists (
    select 1 from public.sports_episodes
     where owner_id = p_owner and status in ('scouting', 'writing', 'recording')
  ) then
    raise exception 'episode_in_progress';
  end if;
  if (select count(*) from public.sports_episode_log
       where owner_id = p_owner and created_at > now() - interval '24 hours') >= p_owner_daily_limit then
    raise exception 'owner_daily_limit';
  end if;
  if (select count(*) from public.sports_episode_log
       where created_at > now() - interval '24 hours') >= p_app_daily_limit then
    raise exception 'app_daily_limit';
  end if;

  insert into public.sports_fans (user_id, listener_name) values (p_owner, p_listener_name)
  on conflict (user_id) do update set listener_name = excluded.listener_name;

  insert into public.sports_episodes (owner_id, teams, listener_name)
  values (p_owner, p_teams, p_listener_name)
  returning id into new_id;
  insert into public.sports_episode_log (owner_id) values (p_owner);
  return new_id;
end;
$$;

-- What the limits count. Kept apart from the episodes, so deleting one doesn't
-- hand back its place.
create table public.sports_episode_log (
  id          bigint generated always as identity primary key,
  owner_id    uuid not null,
  created_at  timestamptz not null default now()
);
create index sports_episode_log_created_idx on public.sports_episode_log (created_at);
-- RLS on with no policy: only the server can see it.
alter table public.sports_episode_log enable row level security;
revoke all on public.sports_episode_log from anon, authenticated;
grant all on public.sports_episode_log to service_role;

-- ---------------------------------------------------------------- worker queue
-- Takes one episode that needs work (p_id, or the one waiting longest). The
-- claim outlasts the step's own timeouts, then frees the episode by itself.
create function public.claim_sports_episode(p_id uuid default null)
returns setof public.sports_episodes
language sql
security definer
set search_path = ''
as $$
  update public.sports_episodes e
     set claimed_until = now() + case when e.status = 'writing' then interval '150 seconds' else interval '90 seconds' end,
         attempts = e.attempts + 1
   where e.id = (
     select q.id from public.sports_episodes q
      where (p_id is null or q.id = p_id)
        and (q.status in ('scouting', 'writing', 'recording')
             or (q.status = 'ready' and q.feed_status in ('queued', 'processing')))
        and (q.claimed_until is null or q.claimed_until < now())
      order by q.updated_at
      limit 1
      for update skip locked
   )
  returning e.*;
$$;

revoke execute on function public.create_sports_episode(uuid, jsonb, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.claim_sports_episode(uuid) from public, anon, authenticated;
grant execute on function public.create_sports_episode(uuid, jsonb, text, integer, integer) to service_role;
grant execute on function public.claim_sports_episode(uuid) to service_role;
