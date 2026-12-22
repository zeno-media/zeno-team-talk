'use client'
import { useEffect, useRef, useState } from 'react'
import { Download, Pause, Play } from 'lucide-react'
import clsx from 'clsx'
import { clock, quarterAt } from '@/lib/clock'
import type { EpisodeView } from '@/lib/types'
import { Pennant } from '@/components/pennant'
import { HOSTS, withoutCues } from '@/supabase/functions/_shared/script'

function BoardTeams({ episode }: { episode: EpisodeView }) {
  return (
    <ul aria-label="Teams" className="flex flex-wrap justify-center gap-x-4 gap-y-2">
      {episode.teams.map((t) => (
        <li key={t.key} className="w-20 sm:w-28">
          <Pennant team={t} className="w-full rounded-sm bg-white/90 p-0.5" />
          <span className="sr-only">{t.name}</span>
        </li>
      ))}
    </ul>
  )
}

const PLAYS = [
  { status: 'scouting', name: 'Scouting', call: 'Checking results, fixtures and headlines.' },
  { status: 'writing', name: 'Writing', call: 'Mack and Jo are working out what to say.' },
  { status: 'recording', name: 'Recording', call: 'On the mic.' },
] as const

/** The board while an episode is being made. */
export function WarmUpBoard({ episode }: { episode: EpisodeView }) {
  const now = PLAYS.findIndex((p) => p.status === episode.status)
  const call =
    episode.status === 'recording' && episode.toRecord
      ? `Recording part ${Math.min(episode.recorded + 1, episode.toRecord)} of ${episode.toRecord}.`
      : PLAYS[now]?.call
  return (
    <section aria-label="Progress" className="board on-dark px-4 py-7 sm:px-10 sm:py-9">
      <BoardTeams episode={episode} />
      <p className="led mt-6 text-center text-5xl sm:text-7xl">WARM UP</p>
      <ol className="mx-auto mt-7 grid max-w-xl grid-cols-3 gap-3">
        {PLAYS.map((p, i) => (
          <li key={p.status} aria-current={i === now ? 'step' : undefined} className="text-center">
            <span className={clsx('mx-auto block h-3 rounded-full', i <= now ? 'bg-amber' : 'bg-board-line', i === now && 'lamp')} />
            <span className={clsx('mt-2 block font-bold', i <= now ? 'text-white' : 'text-led-dim')}>{p.name}</span>
          </li>
        ))}
      </ol>
      <p role="status" className="mt-6 text-center text-lg">
        {call}
      </p>
      <p className="mt-1 text-center text-led-dim">Usually ready in two to four minutes. You can leave and come back.</p>
    </section>
  )
}

/** The dot font draws its colon as two plus signs, so the clock gets two square dots instead. */
function LedClock({ time }: { time: string }) {
  const [minutes, seconds] = time.split(':')
  return (
    <>
      {minutes}
      <span aria-hidden className="mx-[0.08em] inline-flex flex-col gap-[0.22em] align-[0.45em]">
        <span className="size-[0.11em] bg-current" />
        <span className="size-[0.11em] bg-current" />
      </span>
      {seconds}
    </>
  )
}

/** The player: a game clock that counts down, with the episode's four parts as quarters. */
export function Scoreboard({ episode }: { episode: EpisodeView }) {
  const audio = useRef<HTMLAudioElement>(null)
  const transcript = useRef<HTMLDivElement>(null)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState(false)
  const duration = episode.duration ?? 0
  const starts = episode.quarterStarts ?? [0]
  const quarters = episode.script?.quarters ?? []
  const current = quarterAt(time, starts)

  // timeupdate only fires about 4 times a second; that's plenty for a clock.
  useEffect(() => {
    if ('mediaSession' in navigator && episode.title) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: episode.title, artist: 'Zeno Team Talk' })
    }
  }, [episode.title])

  function start() {
    setError(false)
    audio.current?.play().catch((e: unknown) => {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError(true)
    })
  }

  function seek(to: number, play = false) {
    if (!audio.current) return
    audio.current.currentTime = to
    setTime(to)
    if (play) start()
  }

  return (
    <>
      <section aria-label="Player" className="board on-dark px-4 py-6 sm:px-10 sm:py-8">
        <audio
          ref={audio}
          src={`/api/episodes/${episode.id}/audio`}
          preload="metadata"
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => setError(true)}
        />
        <BoardTeams episode={episode} />

        <div className="mt-5 flex flex-col items-center">
          <p className="led text-[6rem] leading-none sm:text-[10rem]" role="timer" aria-label={`${clock(duration - time)} left`}>
            <LedClock time={clock(Math.ceil(duration - time))} />
          </p>
          <button type="button" onClick={() => (playing ? audio.current?.pause() : start())} className="btn-gold mt-4 min-h-14 min-w-44 text-xl">
            {playing ? <Pause aria-hidden="true" fill="currentColor" /> : <Play aria-hidden="true" fill="currentColor" />}
            {playing ? 'Pause' : time > 0 && time < duration - 1 ? 'Resume' : 'Play'}
          </button>
        </div>

        <input
          type="range"
          aria-label="Position"
          aria-valuetext={`${clock(time)} of ${clock(duration)}`}
          className="scrub mt-4"
          min={0}
          max={duration}
          step={1}
          value={Math.min(time, duration)}
          style={{ '--played': `${duration ? (time / duration) * 100 : 0}%` } as React.CSSProperties}
          onChange={(e) => seek(Number(e.target.value))}
        />

        <ol className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {quarters.map((q, i) => (
            <li key={i}>
              <button
                type="button"
                aria-current={i === current ? 'true' : undefined}
                onClick={() => seek(starts[i] ?? 0, true)}
                className={clsx(
                  'flex h-full min-h-16 w-full flex-col rounded-md border-2 px-3 py-2 text-left',
                  i === current ? 'border-amber bg-board-2' : 'border-board-line hover:border-led-dim',
                )}
              >
                <span className={clsx('led text-2xl leading-none', i !== current && 'opacity-60')}>Q{i + 1}</span>
                <span className="mt-1 text-sm font-medium leading-snug">{q.title}</span>
              </button>
            </li>
          ))}
        </ol>
        {error && (
          <p role="alert" className="mt-4 text-center font-bold text-gold">
            The audio didn’t load. Refresh the page and try again.
          </p>
        )}
      </section>

      <div className="mt-5 flex flex-wrap gap-3">
        <a href={`/api/episodes/${episode.id}/audio?download=1`} className="btn-quiet">
          <Download aria-hidden="true" className="h-5 w-5" /> Download MP3
        </a>
        <button type="button" className="btn-quiet" onClick={() => transcript.current?.scrollIntoView({ behavior: 'smooth' })}>
          Read the transcript
        </button>
      </div>

      <div ref={transcript} className="mt-12 rounded-lg bg-paper px-5 py-7 ring-2 ring-line sm:px-10 sm:py-10">
        <h2 className="varsity text-3xl">Transcript</h2>
        {quarters.map((q, i) => (
          <section key={i} className="mt-8">
            <h3 className="flex flex-wrap items-baseline gap-x-3 text-xl font-bold">
              Q{i + 1}: {q.title}
              {i === current && playing && <span className="rounded bg-gold px-2 text-sm">Now playing</span>}
            </h3>
            <dl className="mt-3 space-y-3">
              {q.lines.map((l, j) => (
                <div key={j} className="grid gap-x-4 sm:grid-cols-[4rem_1fr]">
                  <dt className={clsx('font-bold', l.host === 'mack' ? 'text-green' : 'text-[#8a4b00]')}>{HOSTS[l.host]}</dt>
                  <dd className="max-w-[65ch] text-lg leading-relaxed">{withoutCues(l.text)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </>
  )
}
