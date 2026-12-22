/**
 * Sports data adapter: teams, records, results, fixtures and headlines.
 *
 * This is the only file that knows where the data comes from. It reads ESPN's
 * public site feeds, which are unofficial and undocumented: they can change or
 * stop at any time. To use another source, keep the exported types and
 * functions and replace what is inside them.
 *
 * Shared by Next.js (Node) and the worker (Deno): no dependencies.
 */

const BASE = 'https://site.api.espn.com/apis/site/v2/sports'
const TIMEOUT_MS = 15_000
/** Says what is calling. Without it, ESPN turns away the Edge Function's default client name. */
const USER_AGENT = 'sports-podcast-app/1.0'

export const LEAGUES = [
  { id: 'nfl', name: 'NFL', path: 'football/nfl' },
  { id: 'nba', name: 'NBA', path: 'basketball/nba' },
  { id: 'mlb', name: 'MLB', path: 'baseball/mlb' },
  { id: 'nhl', name: 'NHL', path: 'hockey/nhl' },
  { id: 'wnba', name: 'WNBA', path: 'basketball/wnba' },
  { id: 'epl', name: 'Premier League', path: 'soccer/eng.1' },
  { id: 'laliga', name: 'La Liga', path: 'soccer/esp.1' },
  { id: 'mls', name: 'MLS', path: 'soccer/usa.1' },
] as const

export type LeagueId = (typeof LEAGUES)[number]['id']

export interface Team {
  /** "<league>:<team id>", e.g. "nba:18". */
  key: string
  league: LeagueId
  leagueName: string
  id: string
  name: string
  abbr: string
  /** "#rrggbb" */
  color: string
  altColor: string
}

export interface GameResult {
  date: string
  opponent: string
  homeAway: 'home' | 'away' | 'neutral'
  outcome: 'won' | 'lost' | 'drew'
  teamScore: string
  opponentScore: string
}

export interface Fixture {
  date: string
  opponent: string
  homeAway: 'home' | 'away' | 'neutral'
}

export interface Headline {
  date: string
  headline: string
  summary: string
}

export interface TeamFacts {
  team: string
  league: string
  /** The season `record` and `standing` describe. */
  season: string | null
  phase: 'in season' | 'off-season'
  record: string | null
  /** How to read `record`, e.g. "wins-draws-losses". */
  recordFormat: string
  standing: string | null
  /** Newest first. */
  recentResults: GameResult[]
  /** Set when the results are from a season that is over. */
  resultsNote: string | null
  /** Soonest first. */
  upcoming: Fixture[]
  /** Newest first. League-wide stories can be among them. */
  headlines: Headline[]
}

export type FetchInit = RequestInit & { next?: { revalidate: number } }
export type FetchLike = (url: string, init?: FetchInit) => Promise<Response>

/* eslint-disable @typescript-eslint/no-explicit-any -- undocumented JSON, read defensively */

async function getJson(url: string, doFetch: FetchLike, init?: FetchInit): Promise<any> {
  const res = await doFetch(url, { ...init, headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw new Error(`Sports data answered ${res.status}`)
  return res.json()
}

const defaultFetch: FetchLike = (url, init) => fetch(url, init)

function hex(value: unknown, fallback: string) {
  return typeof value === 'string' && /^[0-9a-f]{6}$/i.test(value) ? `#${value.toLowerCase()}` : fallback
}

export function parseTeams(league: (typeof LEAGUES)[number], data: any): Team[] {
  const rows: any[] = data?.sports?.[0]?.leagues?.[0]?.teams ?? []
  return rows
    .map((r) => r?.team)
    .filter((t) => t?.id && t?.displayName)
    .map((t) => ({
      key: `${league.id}:${t.id}`,
      league: league.id,
      leagueName: league.name,
      id: String(t.id),
      name: String(t.displayName),
      abbr: String(t.abbreviation || t.displayName.slice(0, 3)).toUpperCase().slice(0, 5),
      color: hex(t.color, '#23344f'),
      altColor: hex(t.alternateColor, '#ffffff'),
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Every team in every league. A league that fails to load is left out; throws only if all fail. */
export async function fetchTeams(doFetch: FetchLike = defaultFetch, init?: FetchInit): Promise<Team[]> {
  const lists = await Promise.allSettled(
    LEAGUES.map(async (l) => parseTeams(l, await getJson(`${BASE}/${l.path}/teams?limit=100`, doFetch, init))),
  )
  const teams = lists.flatMap((l) => (l.status === 'fulfilled' ? l.value : []))
  if (!teams.length) throw new Error('Could not load any teams')
  return teams
}

/** Calendar day in US Eastern time, e.g. "Tuesday, December 22, 2026": what the hosts say out loud. */
export function spokenDate(value: string | Date): string {
  return new Date(value).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'America/New_York',
  })
}

function scoreText(score: any): string | null {
  const v = typeof score === 'object' && score ? (score.displayValue ?? score.value) : score
  return v === undefined || v === null || v === '' ? null : String(v)
}

type ParsedGame = { at: number; state: string; completed: boolean; result: GameResult | null; fixture: Fixture }

export function parseGames(teamId: string, data: any): ParsedGame[] {
  const out: ParsedGame[] = []
  for (const e of (data?.events ?? []) as any[]) {
    const c = e?.competitions?.[0]
    const us = c?.competitors?.find((x: any) => String(x?.team?.id ?? x?.id) === teamId)
    const them = c?.competitors?.find((x: any) => x !== us)
    const at = Date.parse(e?.date)
    if (!us || !them || Number.isNaN(at)) continue
    const homeAway = c.neutralSite ? 'neutral' : us.homeAway === 'home' ? 'home' : 'away'
    const fixture: Fixture = { date: spokenDate(e.date), opponent: String(them.team?.displayName ?? 'an opponent'), homeAway }
    const completed = c.status?.type?.completed === true
    const teamScore = scoreText(us.score)
    const opponentScore = scoreText(them.score)
    out.push({
      at,
      state: String(c.status?.type?.state ?? ''),
      completed,
      fixture,
      result:
        completed && teamScore !== null && opponentScore !== null
          ? { ...fixture, teamScore, opponentScore, outcome: us.winner ? 'won' : them.winner ? 'lost' : 'drew' }
          : null,
    })
  }
  return out
}

function clean(s: unknown, max: number) {
  return String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

const SOCCER = 'wins-draws-losses'
const RECORD_FORMAT: Partial<Record<LeagueId, string>> = {
  nfl: 'wins-losses-ties (ties only when shown)',
  nhl: 'wins-losses-overtime losses',
  epl: SOCCER,
  laliga: SOCCER,
  mls: SOCCER,
}

const HEADLINE_DAYS = 30
const MAX_HEADLINES = 6

/** Recent written stories, the ones that name the team first. */
export function parseHeadlines(teamName: string, nickname: string, data: any, now: number): Headline[] {
  const names = [teamName, nickname].filter((n) => n.length > 2).map((n) => n.toLowerCase())
  const rows = ((data?.articles ?? []) as any[])
    .filter((a) => a?.headline && a?.type !== 'Media')
    .map((a) => ({ at: Date.parse(a.published), headline: clean(a.headline, 200), summary: clean(a.description, 400) }))
    .filter((a) => !Number.isNaN(a.at) && now - a.at < HEADLINE_DAYS * 86_400_000)
    .map((a) => ({ ...a, own: names.some((n) => `${a.headline} ${a.summary}`.toLowerCase().includes(n)) }))
    .sort((a, b) => Number(b.own) - Number(a.own) || b.at - a.at)
    .slice(0, MAX_HEADLINES)
  return rows.sort((a, b) => b.at - a.at).map((a) => ({ date: spokenDate(new Date(a.at)), headline: a.headline, summary: a.summary }))
}

/** What the hosts may talk about for one team. Throws when even the basics can't be loaded. */
export async function fetchTeamFacts(
  team: Pick<Team, 'league' | 'id' | 'name' | 'leagueName'>,
  now = Date.now(),
  doFetch: FetchLike = defaultFetch,
): Promise<TeamFacts> {
  const league = LEAGUES.find((l) => l.id === team.league)
  if (!league) throw new Error(`Unknown league ${team.league}`)
  const root = `${BASE}/${league.path}`
  const id = encodeURIComponent(team.id)
  const optional = (p: Promise<any>) => p.catch((e) => (console.warn('sports data: optional part missing', e), null))

  // Soccer lists results and fixtures separately (`fixture=true`); the other leagues repeat the full schedule.
  const [info, played, planned, news] = await Promise.all([
    getJson(`${root}/teams/${id}`, doFetch),
    getJson(`${root}/teams/${id}/schedule`, doFetch),
    league.path.startsWith('soccer/') ? optional(getJson(`${root}/teams/${id}/schedule?fixture=true`, doFetch)) : null,
    optional(getJson(`${root}/news?team=${id}&limit=20`, doFetch)),
  ])

  const games = [...parseGames(team.id, played), ...parseGames(team.id, planned)]
  let results = games.filter((g) => g.result)
  let resultsNote: string | null = null
  const upcoming = games.filter((g) => g.state === 'pre' && g.at > now - 6 * 3_600_000).sort((a, b) => a.at - b.at)

  // Between seasons the schedule already shows the next one: go back a year for the last results.
  const scheduleYear = Number(played?.requestedSeason?.year ?? played?.season?.year)
  if (!results.length && scheduleYear) {
    const last = await optional(getJson(`${root}/teams/${id}/schedule?season=${scheduleYear - 1}&seasontype=2`, doFetch))
    results = parseGames(team.id, last).filter((g) => g.result)
    if (results.length) resultsNote = 'From the end of last regular season, which is over. Playoff games are not included.'
  }
  results.sort((a, b) => b.at - a.at)

  const lastPlayed = results[0]?.at
  const nextUp = upcoming[0]?.at
  const soon = 21 * 86_400_000
  const inSeason = (lastPlayed !== undefined && now - lastPlayed < soon) || (nextUp !== undefined && nextUp - now < soon)
  if (!inSeason && results.length && !resultsNote) resultsNote = 'From last season, which is over.'

  const t = info?.team ?? {}
  const total = (t.record?.items ?? []).find((r: any) => r?.type === 'total') ?? t.record?.items?.[0]
  return {
    team: team.name,
    league: team.leagueName,
    season: clean(played?.season?.displayName, 60) || null,
    phase: inSeason ? 'in season' : 'off-season',
    record: clean(total?.summary, 40) || null,
    recordFormat: RECORD_FORMAT[league.id] ?? 'wins-losses',
    standing: clean(t.standingSummary, 80) || null,
    recentResults: results.slice(0, 5).map((g) => g.result!),
    resultsNote,
    upcoming: upcoming.slice(0, 3).map((g) => g.fixture),
    headlines: parseHeadlines(team.name, String(t.name ?? ''), news, now),
  }
}
