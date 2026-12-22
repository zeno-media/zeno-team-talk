-- The team-talk-worker's settings live in Vault. `npm run sync:secrets` pushes
-- them from .env.local with the secret key; they are never committed.
-- Both functions are callable by service_role only.

create function public.get_team_talk_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(substr(name, 11), decrypted_secret), '{}'::jsonb)
  from vault.decrypted_secrets
  where name like 'team\_talk\_%';
$$;

create function public.set_team_talk_secret(secret_name text, secret_value text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  full_name text := 'team_talk_' || secret_name;
  existing uuid;
begin
  if secret_name not in (
    'worker_secret', 'worker_url', 'openai_api_key', 'openai_model', 'elevenlabs_api_key', 'elevenlabs_model',
    'voice_mack', 'voice_jo', 'zeno_api_key', 'zeno_project_id'
  ) then
    raise exception 'unknown team talk secret %', secret_name;
  end if;
  select id into existing from vault.secrets where name = full_name;
  if coalesce(secret_value, '') = '' then
    -- Emptied in .env.local: go back to the default.
    delete from vault.secrets where id = existing;
  elsif existing is null then
    perform vault.create_secret(secret_value, full_name);
  else
    perform vault.update_secret(existing, secret_value);
  end if;
end;
$$;

revoke execute on function public.get_team_talk_config() from public, anon, authenticated;
revoke execute on function public.set_team_talk_secret(text, text) from public, anon, authenticated;
grant execute on function public.get_team_talk_config() to service_role;
grant execute on function public.set_team_talk_secret(text, text) to service_role;

-- ---------------------------------------------------------------- cron
-- Every minute, wake the worker if an episode is waiting: a safety net for
-- steps that were interrupted.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create function app_private.kick_team_talk_worker()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  fn_url text;
  secret text;
  waiting uuid[];
begin
  select array_agg(id) into waiting from (
    select id from public.sports_episodes
     where (status in ('scouting', 'writing', 'recording')
            or (status = 'ready' and feed_status in ('queued', 'processing')))
       and (claimed_until is null or claimed_until < now())
     order by updated_at
     limit 5
  ) w;
  if waiting is null then
    return;
  end if;

  select decrypted_secret into fn_url from vault.decrypted_secrets where name = 'team_talk_worker_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'team_talk_worker_secret';
  if fn_url is null or secret is null then
    raise warning 'team-talk-worker secrets missing in vault (npm run sync:secrets)';
    return;
  end if;

  -- One call per episode: a call has a CPU limit, so they don't share one.
  perform net.http_post(
    url := fn_url,
    headers := jsonb_build_object('content-type', 'application/json', 'x-worker-secret', secret),
    body := jsonb_build_object('episodeId', id),
    timeout_milliseconds := 10000
  ) from unnest(waiting) as id;
end;
$$;

revoke execute on function app_private.kick_team_talk_worker() from public, anon, authenticated;

select cron.schedule('team-talk-worker', '* * * * *', 'select app_private.kick_team_talk_worker()');
