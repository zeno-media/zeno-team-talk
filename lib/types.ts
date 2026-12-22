import type { Script } from '@/supabase/functions/_shared/script'
import type { Team } from '@/supabase/functions/_shared/sports'

export type { Script, Team }

export type EpisodeStatus = 'scouting' | 'writing' | 'recording' | 'ready' | 'failed'
export type FeedStatus = 'queued' | 'processing' | 'published' | 'failed'

export interface EpisodeRow {
  id: string
  owner_id: string
  teams: Team[]
  status: EpisodeStatus
  failed_step: EpisodeStatus | null
  error: string | null
  title: string | null
  description: string | null
  script: Script | null
  parts_total: number | null
  parts: unknown[]
  audio_path: string | null
  duration_seconds: number | null
  quarter_starts: number[] | null
  claimed_until: string | null
  retries: number
  feed_status: FeedStatus | null
  feed_error: string | null
  zeno_episode_key: string | null
  created_at: string
}

export interface Fan {
  user_id: string
  listener_name: string | null
  feed_state: 'off' | 'creating' | 'on'
  zeno_podcast_key: string | null
  rss_url: string | null
  updated_at: string
}

/** What the browser gets: no worker bookkeeping. */
export interface EpisodeView {
  id: string
  teams: Team[]
  status: EpisodeStatus
  error: string | null
  canRetry: boolean
  title: string | null
  description: string | null
  script: Script | null
  recorded: number
  toRecord: number | null
  duration: number | null
  quarterStarts: number[] | null
  feedStatus: FeedStatus | null
  feedError: string | null
  createdAt: string
}

export const MAX_RETRIES = 3

export function toEpisodeView(e: EpisodeRow): EpisodeView {
  return {
    id: e.id,
    teams: e.teams,
    status: e.status,
    error: e.error,
    canRetry: e.status === 'failed' && e.retries < MAX_RETRIES,
    title: e.title,
    description: e.description,
    script: e.status === 'ready' ? e.script : null,
    recorded: e.parts.length,
    toRecord: e.parts_total,
    duration: e.duration_seconds === null ? null : Number(e.duration_seconds),
    quarterStarts: e.quarter_starts,
    feedStatus: e.feed_status,
    feedError: e.feed_error,
    createdAt: e.created_at,
  }
}

export const isWorking = (s: EpisodeStatus) => s === 'scouting' || s === 'writing' || s === 'recording'
