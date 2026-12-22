import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { serverEnv } from '@/lib/env'
import { handle, HttpError } from '@/lib/http'
import { newEpisodeBody, resolveTeams } from '@/lib/picks'
import { createAdminClient } from '@/lib/supabase/admin'
import { getTeams } from '@/lib/teams'
import { kickWorker } from '@/lib/worker'

const REFUSALS: Record<string, [number, string]> = {
  episode_in_progress: [409, 'Your last episode is still being made. Give it a minute.'],
  owner_daily_limit: [429, 'That’s all your episodes for today. Come back tomorrow for fresh news.'],
  app_daily_limit: [429, 'Every episode for today has been made. Try again tomorrow.'],
}

/** Starts a new episode. */
export const POST = handle(async (req: Request) => {
  const user = await requireUser()
  const body = newEpisodeBody.parse(await req.json().catch(() => ({})))
  const teams = resolveTeams(body.teams, await getTeams())

  const { data: id, error } = await createAdminClient().rpc('create_sports_episode', {
    p_owner: user.id,
    p_teams: teams,
    p_listener_name: body.listenerName || null,
    p_owner_daily_limit: serverEnv.episodesPerFan(),
    p_app_daily_limit: serverEnv.episodesPerApp(),
  })
  if (error) {
    const refusal = REFUSALS[error.message]
    if (refusal) throw new HttpError(...refusal)
    throw error
  }
  await kickWorker(id)
  return NextResponse.json({ id }, { status: 201 })
})
