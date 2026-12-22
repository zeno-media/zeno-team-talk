import { NextResponse } from 'next/server'
import { requireEpisodeOwner } from '@/lib/auth'
import { handle, HttpError } from '@/lib/http'
import { isWorking, toEpisodeView } from '@/lib/types'
import { kickWorker } from '@/lib/worker'
import { ignoreNotFound, zeno } from '@/lib/zeno'

type Ctx = RouteContext<'/api/episodes/[id]'>

/** Progress, polled by the open page. Also nudges an episode nobody is working on. */
export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const { episode } = await requireEpisodeOwner((await params).id)
  const pending = isWorking(episode.status) || episode.feed_status === 'queued' || episode.feed_status === 'processing'
  if (pending && (!episode.claimed_until || Date.parse(episode.claimed_until) < Date.now())) await kickWorker(episode.id)
  return NextResponse.json(toEpisodeView(episode))
})

/** Deletes an episode and its audio, and takes it out of the fan's feed. */
export const DELETE = handle(async (_req: Request, { params }: Ctx) => {
  const { episode, db } = await requireEpisodeOwner((await params).id)
  if (isWorking(episode.status) || episode.feed_status === 'queued' || episode.feed_status === 'processing') {
    throw new HttpError(409, 'This episode is still being worked on. Delete it when it’s done.')
  }
  if (episode.zeno_episode_key) {
    const { data: fan } = await db.from('sports_fans').select('zeno_podcast_key').eq('user_id', episode.owner_id).single()
    if (fan?.zeno_podcast_key) {
      await zeno()
        .deleteEpisode(fan.zeno_podcast_key, episode.zeno_episode_key)
        .catch(ignoreNotFound)
    }
  }
  const folder = `${episode.owner_id}/${episode.id}`
  const storage = db.storage.from('sports-audio')
  const { data: parts } = await storage.list(folder)
  const { error: storageError } = await storage.remove([`${folder}.mp3`, ...(parts ?? []).map((p) => `${folder}/${p.name}`)])
  if (storageError) throw storageError
  const { error } = await db.from('sports_episodes').delete().eq('id', episode.id)
  if (error) throw error
  return NextResponse.json({ deleted: true })
})
