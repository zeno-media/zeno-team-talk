import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { FeedPanel } from '@/components/feed-panel'
import { Pennant, teamList } from '@/components/pennant'
import { SiteFooter, SiteHeader } from '@/components/site'
import { currentUser } from '@/lib/auth'
import { clock } from '@/lib/clock'
import { serverEnv } from '@/lib/env'
import { createClient } from '@/lib/supabase/server'
import type { EpisodeRow, Fan } from '@/lib/types'

export const metadata: Metadata = { title: 'My episodes' }

type Row = Pick<EpisodeRow, 'id' | 'teams' | 'status' | 'title' | 'duration_seconds' | 'created_at'>

const STATE = { scouting: 'Being made', writing: 'Being made', recording: 'Being made', failed: 'Needs a retry' } as const

export default async function EpisodesPage() {
  const user = await currentUser()
  if (!user) redirect('/login?next=/episodes')
  const db = await createClient()
  const [episodes, fan] = await Promise.all([
    db
      .from('sports_episodes')
      .select('id, teams, status, title, duration_seconds, created_at')
      .eq('owner_id', user.id)
      .order('created_at', { ascending: false })
      .limit(100)
      .returns<Row[]>(),
    db.from('sports_fans').select('*').eq('user_id', user.id).maybeSingle<Fan>(),
  ])
  if (episodes.error) throw episodes.error

  return (
    <>
      <SiteHeader signedIn />
      <main className="mx-auto w-full max-w-4xl px-4 pt-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="varsity text-4xl sm:text-5xl">My episodes</h1>
          <Link href="/" className="btn-primary">
            New episode
          </Link>
        </div>

        {episodes.data.length ? (
          <ul className="mt-8 space-y-4">
            {episodes.data.map((e) => (
              <li key={e.id} className="drop-shadow-[0_3px_3px_rgb(10_30_20/.22)]">
                <Link href={`/episodes/${e.id}`} className="ticket group flex items-stretch">
                  <span className="min-w-0 flex-1 px-6 py-5">
                    <span className="flex gap-2" aria-hidden="true">
                      {e.teams.map((t) => (
                        <Pennant key={t.key} team={t} className="w-14" />
                      ))}
                    </span>
                    <span className="mt-2 block text-xl font-bold leading-snug group-hover:underline">{e.title ?? 'New episode'}</span>
                    <span className="mt-0.5 block text-muted">{teamList(e.teams)}</span>
                  </span>
                  <span className="flex w-28 shrink-0 flex-col items-center justify-center border-l-3 border-dashed border-line px-3 text-center sm:w-36">
                    <time dateTime={e.created_at} className="font-bold">
                      {new Date(e.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </time>
                    <span className="varsity mt-1 text-xl">
                      {e.status === 'ready' ? clock(Math.ceil(Number(e.duration_seconds))) : <span className="font-sans text-sm font-bold">{STATE[e.status]}</span>}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-8 text-lg">
            No episodes yet.{' '}
            <Link href="/" className="link">
              Pick your teams
            </Link>{' '}
            and the first one is a few minutes away.
          </p>
        )}

        {serverEnv.feedsEnabled() && fan.data && <FeedPanel on={fan.data.feed_state === 'on'} rssUrl={fan.data.rss_url} />}
      </main>
      <SiteFooter />
    </>
  )
}
