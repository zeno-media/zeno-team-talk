'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/api-client'
import { isWorking, type EpisodeView } from '@/lib/types'
import { teamList } from '@/components/pennant'
import { Scoreboard, WarmUpBoard } from '@/components/scoreboard'

const POLL_MS = 3000

export function EpisodeScreen({ initial }: { initial: EpisodeView }) {
  const router = useRouter()
  const [episode, setEpisode] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const working = isWorking(episode.status)
  const publishing = episode.feedStatus === 'queued' || episode.feedStatus === 'processing'

  useEffect(() => {
    if (!working && !publishing) return
    let stopped = false
    const timer = setInterval(async () => {
      try {
        const next = await api<EpisodeView>(`/api/episodes/${initial.id}`)
        if (!stopped) setEpisode(next)
      } catch {
        // A missed poll is fine: the next one catches up.
      }
    }, POLL_MS)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [working, publishing, initial.id])

  async function act(fn: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
    }
    setBusy(false)
  }

  const retry = () =>
    act(async () => {
      await api(`/api/episodes/${episode.id}/retry`, { method: 'POST' })
      setEpisode(await api<EpisodeView>(`/api/episodes/${episode.id}`))
    })
  const remove = () =>
    act(async () => {
      if (!window.confirm('Delete this episode and its audio? This can’t be undone.')) return
      await api(`/api/episodes/${episode.id}`, { method: 'DELETE' })
      router.push('/episodes')
      router.refresh()
    })

  const names = teamList(episode.teams)
  return (
    <>
      <h1 className="varsity text-3xl sm:text-5xl">{episode.title ?? 'Making your episode'}</h1>
      <p className="mb-7 mt-3 max-w-3xl text-lg">{episode.description ?? names}</p>

      {working && <WarmUpBoard episode={episode} />}
      {episode.status === 'ready' && <Scoreboard episode={episode} />}
      {episode.status === 'failed' && (
        <section className="board on-dark px-5 py-9 text-center">
          <p className="led text-5xl sm:text-7xl">TIMEOUT</p>
          <p className="mt-4 text-lg">{episode.error ?? 'Something went wrong'}.</p>
          {episode.canRetry ? (
            <button type="button" className="btn-gold mt-5" disabled={busy} onClick={retry}>
              {busy ? 'Trying again…' : 'Try again'}
            </button>
          ) : (
            <Link href="/" className="btn-gold mt-5">
              Start a new episode
            </Link>
          )}
        </section>
      )}

      {episode.feedStatus && (
        <p role="status" className="mt-6">
          {episode.feedStatus === 'published' && 'This episode is in your podcast feed.'}
          {publishing && 'Adding this episode to your podcast feed…'}
          {episode.feedStatus === 'failed' && (
            <>
              This episode didn’t reach your podcast feed: {episode.feedError}.{' '}
              <button type="button" className="link" disabled={busy} onClick={retry}>
                Try again
              </button>
            </>
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 font-bold text-danger">
          {error}
        </p>
      )}
      {!working && (
        <button type="button" className="mt-8 min-h-11 font-bold text-danger underline underline-offset-4" disabled={busy || publishing} onClick={remove}>
          Delete this episode
        </button>
      )}
    </>
  )
}
