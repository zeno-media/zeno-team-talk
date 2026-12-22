import 'server-only'
import { serverEnv } from '@/lib/env'

/**
 * Asks the team-talk-worker Edge Function to work on an episode now, instead of
 * waiting for the every-minute cron job. Best effort: cron picks up what this misses.
 */
export async function kickWorker(episodeId?: string) {
  try {
    const res = await fetch(serverEnv.workerUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-worker-secret': serverEnv.workerSecret() },
      body: JSON.stringify({ episodeId }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) console.warn('team-talk-worker answered', res.status, await res.text().catch(() => ''))
  } catch (e) {
    console.warn('team-talk-worker could not be reached', e)
  }
}
