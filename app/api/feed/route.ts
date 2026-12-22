import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { publicEnv, serverEnv } from '@/lib/env'
import { handle, HttpError } from '@/lib/http'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Fan } from '@/lib/types'
import { kickWorker } from '@/lib/worker'
import { ignoreNotFound, zeno } from '@/lib/zeno'

export const runtime = 'nodejs'

/**
 * Turns the fan's podcast feed on: makes their podcast with the Zeno MCP, then queues
 * their finished episodes to be published there. Anyone with the feed's link can listen.
 */
export const POST = handle(async () => {
  const user = await requireUser()
  if (!serverEnv.feedsEnabled()) throw new HttpError(503, 'Podcast feeds aren’t set up on this site')
  const db = createAdminClient()

  // Claim it, so two clicks never make two podcasts. A claim left behind by a crash expires.
  const stale = new Date(Date.now() - 2 * 60_000).toISOString()
  const { data: claimed, error } = await db
    .from('sports_fans')
    .update({ feed_state: 'creating' })
    .eq('user_id', user.id)
    .or(`feed_state.eq.off,and(feed_state.eq.creating,updated_at.lt.${stale})`)
    .select('*')
    .returns<Fan[]>()
  if (error) throw error
  const fan = claimed[0]
  if (!fan) throw new HttpError(409, 'Make an episode first, or wait a moment if you just turned this on')

  try {
    const cover = await readFile(path.join(process.cwd(), 'public', 'feed-cover.jpg'))
    const title = fan.listener_name ? `${fan.listener_name}’s Team Talk` : 'My Team Talk'
    const key = await zeno().createPodcast(
      {
        title,
        description: 'Five minutes on the teams I follow. Made by AI with Zeno Team Talk.',
        summary: 'Five minutes on the teams I follow.',
        author: 'Zeno Team Talk',
        ownerName: 'Zeno Team Talk',
        ownerEmail: serverEnv.feedOwnerEmail(),
        categories: ['Sports'],
        language: 'en',
        // A local address would mean nothing in a public feed.
        ...(publicEnv.siteUrl().startsWith('https://') ? { link: publicEnv.siteUrl() } : {}),
        explicit: false,
      },
      { data: cover, type: 'image/jpeg' },
      randomUUID(),
    )
    const { error: saveError } = await db
      .from('sports_fans')
      .update({ feed_state: 'on', zeno_podcast_key: key })
      .eq('user_id', user.id)
    if (saveError) {
      await zeno().deletePodcast(key).catch((e) => console.error('orphaned Zeno podcast', key, e))
      throw saveError
    }
    const rss = await zeno().getRssFeedUrl(key).catch(() => undefined)
    if (rss) await db.from('sports_fans').update({ rss_url: rss }).eq('user_id', user.id)
  } catch (e) {
    await db.from('sports_fans').update({ feed_state: 'off' }).eq('user_id', user.id).eq('feed_state', 'creating')
    throw e
  }

  // The worker starts with the one waiting longest; the cron job sends the rest.
  await db
    .from('sports_episodes')
    .update({ feed_status: 'queued', feed_error: null, zeno_episode_key: null, claimed_until: null, attempts: 0 })
    .eq('owner_id', user.id)
    .eq('status', 'ready')
  await kickWorker()
  return NextResponse.json({ on: true }, { status: 201 })
})

/** Turns the feed off: deletes the fan's podcast from Zeno. Their episodes stay in the app. */
export const DELETE = handle(async () => {
  const user = await requireUser()
  const db = createAdminClient()
  const { data: fan } = await db.from('sports_fans').select('*').eq('user_id', user.id).maybeSingle<Fan>()
  if (fan?.feed_state !== 'on' || !fan.zeno_podcast_key) throw new HttpError(409, 'Your feed is already off')
  await zeno()
    .deletePodcast(fan.zeno_podcast_key)
    .catch(ignoreNotFound)
  const { error } = await db
    .from('sports_fans')
    .update({ feed_state: 'off', zeno_podcast_key: null, rss_url: null })
    .eq('user_id', user.id)
  if (error) throw error
  await db
    .from('sports_episodes')
    .update({ feed_status: null, feed_error: null, zeno_episode_key: null, zeno_task_id: null })
    .eq('owner_id', user.id)
  return NextResponse.json({ on: false })
})
