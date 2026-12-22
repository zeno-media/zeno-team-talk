/// <reference lib="deno.ns" />
// team-talk-worker: makes the episodes.
//
//   scouting  -> fetch each team's results, fixtures and headlines
//   writing   -> write the script from those facts
//   recording -> voice one part per call, then join the parts into one MP3
//   ready     -> done; if the fan's feed is on, copy the episode to Zeno and publish it
//
// Each call does ONE step of ONE episode and then calls itself for the next, to
// stay inside the Edge Function limits (150 s and 2 s of CPU on the free plan).
// pg_cron restarts anything that stopped.
//
// POST { episodeId }  -> work on that episode
// POST {}             -> work on the one waiting longest
//
// Auth: the `x-worker-secret` header must equal WORKER_SECRET.
// Deploy with verify_jwt = false (see supabase/config.toml).

import { createBackend, type Backend } from '../_shared/backend.ts'
import { audioFrames, joinStreams } from '../_shared/mp3.ts'
import { writeScript, type Script } from '../_shared/script.ts'
import { fetchTeamFacts, type Team, type TeamFacts } from '../_shared/sports.ts'
import { speak, splitForVoice, VoiceAccountError } from '../_shared/voice.ts'
import { createZenoClient, ZenoError } from '../_shared/zeno.ts'

const BUCKET = 'sports-audio'
const MAX_ATTEMPTS = 3
const FEED_TIMEOUT_MINUTES = 30
const FEED_POLL_SECONDS = 10

type Config = Record<string, string | undefined>

type Part = { quarter: number; seconds: number; bytes: number }

type Episode = {
  id: string
  owner_id: string
  teams: Team[]
  listener_name: string | null
  status: 'scouting' | 'writing' | 'recording' | 'ready' | 'failed'
  title: string | null
  description: string | null
  facts: TeamFacts[] | null
  script: Script | null
  parts: Part[]
  audio_path: string | null
  duration_seconds: number | null
  attempts: number
  feed_status: string | null
  feed_started_at: string | null
  zeno_episode_key: string | null
  zeno_task_id: string | null
}

function env(name: string): string {
  const v = Deno.env.get(name)
  if (!v) throw new Error(`Missing env ${name}`)
  return v
}

let cached: { at: number; value: Config } | undefined

/** Settings come from Vault (see `npm run sync:secrets`). */
async function loadConfig(db: Backend): Promise<Config> {
  if (cached && Date.now() - cached.at < 60_000) return cached.value
  cached = { at: Date.now(), value: (await db.rpc<Config | null>('get_team_talk_config')) ?? {} }
  return cached.value
}

function setting(config: Config, name: string): string {
  const v = config[name]
  if (!v) throw new Error(`${name} is not set up (npm run sync:secrets)`)
  return v
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function errorText(e: unknown) {
  if (e instanceof ZenoError) return `Zeno: ${e.message}${e.hint ? ` (${e.hint})` : ''}`
  if (e instanceof DOMException && e.name === 'TimeoutError') return 'A service took too long to answer'
  return e instanceof Error ? e.message : String(e)
}

/** Saves progress and lets go of the episode. A finished step starts the next one with fresh attempts. */
async function save(db: Backend, id: string, patch: Record<string, unknown>) {
  await db.update('sports_episodes', id, { claimed_until: null, attempts: 0, ...patch })
}

// ---------------------------------------------------------------- steps

async function scout(db: Backend, ep: Episode) {
  const facts = await Promise.all(ep.teams.map((t) => fetchTeamFacts(t)))
  await save(db, ep.id, { facts, status: 'writing' })
}

async function write(db: Backend, config: Config, ep: Episode) {
  const script = await writeScript(ep.facts ?? [], {
    apiKey: setting(config, 'openai_api_key'),
    model: config.openai_model,
    listenerName: ep.listener_name,
  })
  await save(db, ep.id, {
    script,
    title: script.title,
    description: script.description,
    parts: [],
    parts_total: splitForVoice(script).length,
    status: 'recording',
  })
}

const partPath = (ep: Episode, i: number) => `${ep.owner_id}/${ep.id}/part-${i}.mp3`

async function record(db: Backend, config: Config, ep: Episode) {
  const todo = splitForVoice(ep.script!)
  const next = ep.parts.length

  if (next < todo.length) {
    const mp3 = await speak(todo[next].lines, {
      apiKey: setting(config, 'elevenlabs_api_key'),
      model: config.elevenlabs_model,
      voices: { mack: config.voice_mack, jo: config.voice_jo },
    })
    const { bytes, seconds } = audioFrames(mp3)
    await db.upload(partPath(ep, next), bytes)
    await save(db, ep.id, { parts: [...ep.parts, { quarter: todo[next].quarter, seconds, bytes: bytes.length }] })
    return
  }

  const paths = todo.map((_, i) => partPath(ep, i))
  const audioPath = `${ep.owner_id}/${ep.id}.mp3`
  const total = ep.parts.reduce((n, p) => n + p.bytes, 0)
  // Streamed, so the whole episode is never in memory.
  await db.upload(audioPath, joinStreams(paths.map((path) => async () => (await db.download(path)).body!), total))

  const starts: number[] = []
  let at = 0
  for (const p of ep.parts) {
    starts[p.quarter] ??= Math.round(at * 100) / 100
    at += p.seconds
  }
  const fan = await db.first<{ feed_state: string }>('sports_fans', 'feed_state', 'user_id', ep.owner_id)
  await save(db, ep.id, {
    status: 'ready',
    audio_path: audioPath,
    duration_seconds: Math.round(at * 100) / 100,
    quarter_starts: starts,
    ...(fan?.feed_state === 'on' ? { feed_status: 'queued', feed_error: null } : {}),
  })
  await db.remove(paths)
}

/** Copies a finished episode to the fan's Zeno podcast and publishes it. */
async function publish(db: Backend, config: Config, ep: Episode) {
  const fan = await db.first<{ feed_state: string; zeno_podcast_key: string | null }>(
    'sports_fans',
    'feed_state,zeno_podcast_key',
    'user_id',
    ep.owner_id,
  )
  if (fan?.feed_state !== 'on' || !fan.zeno_podcast_key) {
    await save(db, ep.id, { feed_status: null })
    return
  }
  const podcast = fan.zeno_podcast_key
  const zeno = createZenoClient({
    apiKey: setting(config, 'zeno_api_key'),
    projectId: config.zeno_project_id,
  })

  if (ep.feed_status === 'queued') {
    let key = ep.zeno_episode_key
    if (!key) {
      const about = ep.description || ep.title || 'Team Talk'
      // Made once per podcast and episode, however often this step runs.
      key = await zeno.createEpisode(
        podcast,
        { title: ep.title ?? 'Team Talk', description: about, summary: about, explicit: false },
        `${podcast}:${ep.id}`,
      )
      await db.update('sports_episodes', ep.id, { zeno_episode_key: key })
    }
    const audio = await (await db.download(ep.audio_path!)).arrayBuffer()
    const task = await zeno.uploadEpisodeAudio(podcast, key, audio)
    await save(db, ep.id, { feed_status: 'processing', zeno_task_id: task, feed_started_at: new Date().toISOString() })
    return
  }

  const outcome = await zeno.uploadStatus(ep.zeno_task_id!)
  if (outcome === 'done') {
    await zeno.publishEpisode(podcast, ep.zeno_episode_key!)
    await save(db, ep.id, { feed_status: 'published', feed_error: null })
  } else if (outcome === 'failed' || Date.now() - Date.parse(ep.feed_started_at!) > FEED_TIMEOUT_MINUTES * 60_000) {
    await save(db, ep.id, { feed_status: 'failed', feed_error: 'Zeno could not process the audio' })
  } else {
    await save(db, ep.id, { claimed_until: new Date(Date.now() + FEED_POLL_SECONDS * 1000).toISOString() })
  }
}

/** Runs one step. Returns true when another can start right away. */
async function step(db: Backend, config: Config, ep: Episode): Promise<boolean> {
  const making = ep.status !== 'ready'
  try {
    // A step that keeps being cut off (not even reaching `catch`) stops here.
    if (ep.attempts > MAX_ATTEMPTS) throw new Error('This step kept being interrupted')
    if (ep.status === 'scouting') await scout(db, ep)
    else if (ep.status === 'writing') await write(db, config, ep)
    else if (ep.status === 'recording') await record(db, config, ep)
    else await publish(db, config, ep)
    return making || ep.feed_status === 'queued'
  } catch (e) {
    console.error('step failed', ep.id, ep.status, ep.feed_status, 'attempt', ep.attempts, e)
    const giveUp = ep.attempts >= MAX_ATTEMPTS || e instanceof VoiceAccountError
    const patch = giveUp
      ? making
        ? { status: 'failed', failed_step: ep.status, error: errorText(e) }
        : { feed_status: 'failed', feed_error: errorText(e) }
      : // Wait a little longer after each failure, then the cron job or the open page tries again.
        { attempts: ep.attempts, claimed_until: new Date(Date.now() + ep.attempts * 10_000).toISOString() }
    await save(db, ep.id, patch).catch((err) => console.error('could not save the failure', ep.id, err))
    return false
  }
}

async function run(db: Backend, config: Config, episodeId?: string) {
  const [ep] = await db.rpc<Episode[]>('claim_sports_episode', { p_id: episodeId ?? null })
  if (ep && (await step(db, config, ep))) await callSelf(config, ep.id)
}

async function callSelf(config: Config, episodeId: string) {
  try {
    const res = await fetch(setting(config, 'worker_url'), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-worker-secret': setting(config, 'worker_secret') },
      body: JSON.stringify({ episodeId }),
      signal: AbortSignal.timeout(10_000),
    })
    await res.body?.cancel()
  } catch (e) {
    console.warn('could not start the next step; the cron job will', e)
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)

  const db = createBackend({ url: env('SUPABASE_URL'), key: env('SUPABASE_SERVICE_ROLE_KEY'), bucket: BUCKET })
  const config = await loadConfig(db)
  const secret = req.headers.get('x-worker-secret') ?? ''
  if (!config.worker_secret || !timingSafeEqual(secret, config.worker_secret)) return json({ error: 'unauthorized' }, 401)

  const body = (await req.json().catch(() => ({}))) as { episodeId?: unknown }
  const episodeId = typeof body.episodeId === 'string' ? body.episodeId : undefined

  // Answer now; the step carries on in the background.
  EdgeRuntime.waitUntil(run(db, config, episodeId).catch((e) => console.error('run failed', e)))
  return json({ accepted: true }, 202)
})

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }
