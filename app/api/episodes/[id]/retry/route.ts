import { NextResponse } from 'next/server'
import { requireEpisodeOwner } from '@/lib/auth'
import { handle, HttpError } from '@/lib/http'
import { MAX_RETRIES } from '@/lib/types'
import { kickWorker } from '@/lib/worker'

/** Picks up a failed episode at the step that failed: finished work isn't paid for twice. */
export const POST = handle(async (_req: Request, { params }: RouteContext<'/api/episodes/[id]/retry'>) => {
  const { episode, db } = await requireEpisodeOwner((await params).id)
  const fresh = { attempts: 0, claimed_until: null }

  let query
  if (episode.status === 'failed') {
    if (episode.retries >= MAX_RETRIES) throw new HttpError(409, 'This one can’t be saved. Start a new episode.')
    query = db
      .from('sports_episodes')
      .update({ ...fresh, status: episode.failed_step ?? 'scouting', failed_step: null, error: null, retries: episode.retries + 1 })
      .eq('status', 'failed')
  } else if (episode.feed_status === 'failed') {
    query = db.from('sports_episodes').update({ ...fresh, feed_status: 'queued', feed_error: null }).eq('feed_status', 'failed')
  } else {
    throw new HttpError(409, 'There’s nothing to retry')
  }
  const { error } = await query.eq('id', episode.id)
  if (error) throw error
  await kickWorker(episode.id)
  return NextResponse.json({ retrying: true })
})
