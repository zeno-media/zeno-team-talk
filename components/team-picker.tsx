'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Check, Search, X } from 'lucide-react'
import clsx from 'clsx'
import { api } from '@/lib/api-client'
import { MAX_TEAMS } from '@/lib/picks'
import type { Team } from '@/lib/types'
import { EmptyPennant, Pennant, teamList } from '@/components/pennant'
import { usePicks } from '@/components/use-picks'

const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()

export function TeamPicker({
  teams,
  leagues,
  signedIn,
  listenerName,
}: {
  teams: Team[]
  leagues: { id: string; name: string }[]
  signedIn: boolean
  listenerName: string
}) {
  const router = useRouter()
  const [saved, setPicks] = usePicks()
  const [league, setLeague] = useState(leagues[0]?.id)
  const [query, setQuery] = useState('')
  const [name, setName] = useState(listenerName)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState('')

  const picked = saved.flatMap((k) => teams.find((t) => t.key === k) ?? []).slice(0, MAX_TEAMS)
  const full = picked.length >= MAX_TEAMS
  const q = fold(query.trim())
  const shown = q ? teams.filter((t) => fold(`${t.name} ${t.abbr}`).includes(q)) : teams.filter((t) => t.league === league)

  function toggle(team: Team) {
    setError(null)
    if (picked.some((t) => t.key === team.key)) {
      setPicks(picked.filter((t) => t.key !== team.key).map((t) => t.key))
      setNote(`${team.name} taken down`)
    } else if (full) {
      setNote(`Your wall is full. Take a pennant down to add ${team.name}.`)
    } else {
      setPicks([...picked.map((t) => t.key), team.key])
      setNote(`${team.name} pinned, ${picked.length + 1} of ${MAX_TEAMS}`)
    }
  }

  async function make() {
    if (!signedIn) {
      router.push('/signup?next=/')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const { id } = await api<{ id: string }>('/api/episodes', {
        method: 'POST',
        json: { teams: picked.map((t) => t.key), listenerName: name.trim() || undefined },
      })
      router.push(`/episodes/${id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
      setBusy(false)
    }
  }

  const cta = busy ? 'Tipping off…' : signedIn ? 'Make my podcast' : 'Sign up and make it'

  return (
    <>
      <section aria-labelledby="hero" className="mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6 sm:pt-6">
        <h1 id="hero" className="varsity text-[2.5rem] sm:text-6xl">
          Your teams. Your podcast.{' '}
          <span className="block text-green">Five minutes.</span>
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-ink sm:text-xl">
          Pin up to five teams from any league. Two hosts talk you through the results, the news and what’s next.
        </p>

        {/* The wall: pinned pennants on a string */}
        <div className="relative mt-8">
          <div aria-hidden="true" className="absolute inset-x-0 top-2 h-1 rounded-full bg-ink/75" />
          <ul aria-label="Your wall" className="grid grid-cols-3 gap-x-3 gap-y-5 pt-1 sm:grid-cols-5 sm:gap-x-5">
            {Array.from({ length: MAX_TEAMS }, (_, i) => {
              const team = picked[i]
              return (
                <li key={team?.key ?? `empty-${i}`} className={clsx('relative', !team && i > 2 && 'hidden sm:block')}>
                  {team ? (
                    <button type="button" onClick={() => toggle(team)} aria-label={`Take down ${team.name}`} className="group block w-full text-left">
                      <Pennant team={team} className="pin-up w-full drop-shadow-[0_5px_4px_rgb(10_30_20/.28)]" />
                      <span className="mt-1 flex items-start gap-1 text-sm font-bold leading-tight sm:text-base">
                        <X aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-muted group-hover:text-danger" />
                        {team.name}
                      </span>
                    </button>
                  ) : (
                    <EmptyPennant className="w-full" />
                  )}
                </li>
              )
            })}
          </ul>
        </div>

        <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-end">
          {signedIn && (
            <div className="sm:w-64">
              <label htmlFor="name" className="label">
                What should the hosts call you? <span className="font-normal text-muted">Optional</span>
              </label>
              <input id="name" className="input" maxLength={24} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
          )}
          <button type="button" className="btn-primary min-h-13 px-7 text-lg" disabled={!picked.length || busy} onClick={make}>
            {cta} <ArrowRight aria-hidden="true" className="h-5 w-5" />
          </button>
          {!picked.length && <p className="text-muted sm:pb-3.5">Pick a team below to start.</p>}
        </div>
        {error && (
          <p role="alert" className="mt-4 font-bold text-danger">
            {error}
          </p>
        )}
        <p aria-live="polite" className={full && note.startsWith('Your wall') ? 'mt-4 font-bold' : 'sr-only'}>
          {note}
        </p>
      </section>

      <div className="stripe mt-12" />

      <section aria-labelledby="teams" className="mx-auto w-full max-w-6xl px-4 pt-10 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="teams" className="varsity text-3xl">
            Pick your teams
          </h2>
          <div className="relative sm:w-72">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-muted" />
            <input
              type="search"
              aria-label="Search all teams"
              placeholder="Search all teams"
              className="input pl-10"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        <div role="group" aria-label="League" className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 py-1.5 sm:mx-0 sm:flex-wrap sm:px-0">
          {leagues.map((l) => {
            const on = !q && l.id === league
            const count = picked.filter((t) => t.league === l.id).length
            return (
              <button
                key={l.id}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setLeague(l.id)
                  setQuery('')
                }}
                className={clsx(
                  'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md border-2 px-4 font-bold',
                  on ? 'border-ink bg-ink text-white' : 'border-line bg-paper hover:border-ink',
                )}
              >
                {l.name}
                {count > 0 && <span className="rounded bg-gold px-1.5 text-sm text-ink">{count}</span>}
              </button>
            )
          })}
        </div>

        {shown.length ? (
          <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
            {shown.map((t) => {
              const on = picked.some((p) => p.key === t.key)
              return (
                <li key={t.key}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(t)}
                    className={clsx(
                      'group block w-full rounded-lg p-2 text-left transition-colors',
                      on ? 'bg-paper ring-3 ring-green' : 'hover:bg-paper/80',
                      full && !on && 'opacity-60',
                    )}
                  >
                    <Pennant team={t} className="w-full transition-transform duration-150 group-hover:-rotate-2" />
                    <span className="mt-1.5 flex items-start gap-1.5 font-bold leading-tight">
                      {on && <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-green" strokeWidth={3.5} />}
                      <span>
                        {t.name}
                        {q && <span className="block text-sm font-medium text-muted">{t.leagueName}</span>}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="mt-8 text-lg">
            {q ? `No team matches “${query.trim()}”.` : 'This league didn’t load. Refresh the page to try again.'}
          </p>
        )}
      </section>

      {picked.length > 0 && (
        <div className="on-dark sticky bottom-0 z-10 mt-10 bg-ink text-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <p className="min-w-0 truncate font-medium">
              <span className="font-bold text-gold">
                {picked.length} of {MAX_TEAMS}
              </span>{' '}
              <span className="hidden sm:inline">{teamList(picked)}</span>
            </p>
            <button type="button" className="btn-gold shrink-0" disabled={busy} onClick={make}>
              {cta}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
