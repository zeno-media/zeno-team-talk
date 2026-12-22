import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchTeamFacts,
  fetchTeams,
  LEAGUES,
  parseGames,
  parseHeadlines,
  parseTeams,
  spokenDate,
  type FetchLike,
} from '@/supabase/functions/_shared/sports'

const NOW = Date.parse('2026-12-22T18:00:00Z')
const knicks = { league: 'nba', leagueName: 'NBA', id: '18', name: 'New York Knicks' } as const
const arsenal = { league: 'epl', leagueName: 'Premier League', id: '359', name: 'Arsenal' } as const

function game(date: string, us: string | null, them: string | null, opts: { home?: boolean; id?: string; neutral?: boolean } = {}) {
  const done = us !== null && them !== null
  const winner = (a: string | null, b: string | null) => done && Number(a) > Number(b)
  const { home = true, id = '18' } = opts
  return {
    date,
    competitions: [
      {
        neutralSite: opts.neutral ?? false,
        status: { type: { state: done ? 'post' : 'pre', completed: done } },
        competitors: [
          { homeAway: home ? 'away' : 'home', team: { id: '99', displayName: 'Rivals' }, score: done ? { displayValue: them } : undefined, winner: winner(them, us) },
          { homeAway: home ? 'home' : 'away', team: { id, displayName: 'Us' }, score: done ? { displayValue: us } : undefined, winner: winner(us, them) },
        ],
      },
    ],
  }
}

/** Answers by the first URL fragment that matches; anything else is a 404. */
function fakeFetch(routes: [string, unknown][]) {
  const urls: string[] = []
  const fn: FetchLike = async (url) => {
    urls.push(url)
    const hit = routes.find(([part]) => url.includes(part))
    return hit ? Response.json(hit[1]) : new Response('', { status: 404 })
  }
  return { fn, urls }
}

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}))
afterEach(() => void vi.restoreAllMocks())

describe('teams', () => {
  const data = (teams: unknown[]) => ({ sports: [{ leagues: [{ teams: teams.map((team) => ({ team })) }] }] })

  it('sorts teams, cleans colors and skips broken rows', () => {
    const teams = parseTeams(LEAGUES[1], data([{ id: 2, displayName: 'Zed', abbreviation: 'zed', color: 'ABCDEF' }, { id: '1', displayName: 'Able', color: 'nope' }, {}]))
    expect(teams.map((t) => t.key)).toEqual(['nba:1', 'nba:2'])
    expect(teams[0]).toMatchObject({ abbr: 'ABL', color: '#23344f', altColor: '#ffffff' })
    expect(teams[1]).toMatchObject({ abbr: 'ZED', color: '#abcdef' })
    expect(parseTeams(LEAGUES[1], {})).toEqual([])
  })

  it('leaves out a league that fails, and throws only when all do', async () => {
    const { fn } = fakeFetch([['basketball/nba', data([{ id: '18', displayName: 'New York Knicks' }])]])
    expect((await fetchTeams(fn)).map((t) => t.key)).toEqual(['nba:18'])
    await expect(fetchTeams(fakeFetch([]).fn)).rejects.toThrow('Could not load any teams')
  })
})

describe('parseGames', () => {
  it('reads wins, losses, draws and the venue from our side', () => {
    const games = parseGames('18', {
      events: [
        game('2026-12-01T00:00Z', '110', '99'),
        game('2026-12-03T00:00Z', '90', '99', { home: false }),
        game('2026-12-05T00:00Z', '0', '0', { neutral: true }),
        game('2026-12-30T00:00Z', null, null),
      ],
    })
    expect(games.map((g) => g.result?.outcome)).toEqual(['won', 'lost', 'drew', undefined])
    expect(games.map((g) => g.fixture.homeAway)).toEqual(['home', 'away', 'neutral', 'home'])
    expect(games[0].result).toMatchObject({ teamScore: '110', opponentScore: '99', opponent: 'Rivals' })
    expect(games[2].result?.teamScore).toBe('0')
  })

  it('skips games it cannot read', () => {
    expect(parseGames('18', { events: [{}, { date: 'x', competitions: [{}] }, game('2026-12-01T00:00Z', '1', '0', { id: '7' })] })).toEqual([])
    expect(parseGames('18', null)).toEqual([])
  })

  it('says dates as the US Eastern day', () => {
    expect(spokenDate('2026-12-24T00:30Z')).toBe('Wednesday, December 23, 2026')
  })
})

describe('parseHeadlines', () => {
  const story = (published: string, headline: string, type = 'Story', description = '') => ({ published, headline, type, description })

  it('drops videos and old stories, newest first', () => {
    const got = parseHeadlines('New York Knicks', 'Knicks', {
      articles: [
        story('2026-12-20T12:00:00Z', 'Older'),
        story('2026-12-21T12:00:00Z', 'Newer'),
        story('2026-12-21T12:00:00Z', 'Clip', 'Media'),
        story('2026-10-01T12:00:00Z', 'Ancient'),
        story('nonsense', 'Undated'),
      ],
    }, NOW)
    expect(got.map((h) => h.headline)).toEqual(['Newer', 'Older'])
  })

  it('keeps stories about the team ahead of newer league-wide ones', () => {
    const league = Array.from({ length: 8 }, (_, i) => story(`2026-12-2${i % 3}T12:00:00Z`, `League story ${i}`))
    const own = story('2026-12-01T12:00:00Z', 'Trade talk', 'Story', 'The KNICKS are listening.')
    const got = parseHeadlines('New York Knicks', 'Knicks', { articles: [...league, own] }, NOW)
    expect(got).toHaveLength(6)
    expect(got.map((h) => h.headline)).toContain('Trade talk')
    expect(parseHeadlines('X', '', null, NOW)).toEqual([])
  })
})

describe('fetchTeamFacts', () => {
  it('collects an in-season team', async () => {
    const { fn, urls } = fakeFetch([
      ['/teams/18/schedule', {
        season: { displayName: '2026-27', year: 2027 },
        events: [
          ...Array.from({ length: 7 }, (_, i) => game(`2026-12-${10 + i}T00:00Z`, String(100 + i), '99')),
          ...Array.from({ length: 5 }, (_, i) => game(`2026-12-${24 + i}T00:00Z`, null, null)),
        ],
      }],
      ['/news?team=18', { articles: [{ headline: 'Hello', published: '2026-12-21T00:00:00Z' }] }],
      ['/teams/18', { team: { name: 'Knicks', standingSummary: '3rd', record: { items: [{ type: 'home', summary: '8-4' }, { type: 'total', summary: '15-14' }] } } }],
    ])
    const f = await fetchTeamFacts(knicks, NOW, fn)
    expect(f).toMatchObject({ phase: 'in season', record: '15-14', standing: '3rd', season: '2026-27', resultsNote: null })
    expect(f.recentResults.map((r) => r.teamScore)).toEqual(['106', '105', '104', '103', '102'])
    expect(f.upcoming).toHaveLength(3)
    expect(f.headlines).toHaveLength(1)
    expect(urls.some((u) => u.includes('fixture=true') || u.includes('season='))).toBe(false)
  })

  it('goes back to last season when the new schedule has no results', async () => {
    const { fn, urls } = fakeFetch([
      ['schedule?season=2026', { events: [game('2026-09-25T00:00Z', '6', '3')] }],
      ['/schedule', { season: { displayName: '2026' }, requestedSeason: { year: 2027 }, events: [game('2027-03-25T17:00Z', null, null)] }],
      ['/teams/18', { team: {} }],
    ])
    const f = await fetchTeamFacts(knicks, NOW, fn)
    expect(f.phase).toBe('off-season')
    expect(f.recentResults).toHaveLength(1)
    expect(f.resultsNote).toMatch(/last regular season/)
    expect(f.upcoming).toHaveLength(1)
    expect(urls.some((u) => u.includes('season=2026&seasontype=2'))).toBe(true)
  })

  it('copes without news, record or games', async () => {
    const { fn } = fakeFetch([['/schedule', {}], ['/teams/18', {}]])
    expect(await fetchTeamFacts(knicks, NOW, fn)).toMatchObject({
      record: null, standing: null, season: null, headlines: [], recentResults: [], upcoming: [], phase: 'off-season',
    })
  })

  it('joins soccer results and fixtures and labels draws', async () => {
    const { fn } = fakeFetch([
      ['fixture=true', { events: [game('2026-12-27T19:00Z', null, null, { id: '359', home: false })] }],
      ['/schedule', { events: [game('2026-12-19T15:00Z', '1', '1', { id: '359' })] }],
      ['/teams/359', { team: { record: { items: [{ summary: '11-4-1' }] } } }],
    ])
    const f = await fetchTeamFacts(arsenal, NOW, fn)
    expect(f).toMatchObject({ record: '11-4-1', recordFormat: 'wins-draws-losses', phase: 'in season' })
    expect(f.recentResults[0].outcome).toBe('drew')
    expect(f.upcoming[0].homeAway).toBe('away')
  })

  it('fails when the team or its schedule cannot be loaded', async () => {
    await expect(fetchTeamFacts(knicks, NOW, fakeFetch([['/schedule', {}]]).fn)).rejects.toThrow('404')
    await expect(fetchTeamFacts({ ...knicks, league: 'xfl' as never }, NOW, fakeFetch([]).fn)).rejects.toThrow('Unknown league')
  })
})
