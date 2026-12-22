import { describe, expect, it } from 'vitest'
import { newEpisodeBody, resolveTeams } from '@/lib/picks'
import type { Team } from '@/lib/types'

const team = (key: string) => ({ key, name: key }) as Team
const all = [team('nba:18'), team('epl:359')]

describe('newEpisodeBody', () => {
  it('takes one to five teams', () => {
    expect(newEpisodeBody.safeParse({ teams: [] }).success).toBe(false)
    expect(newEpisodeBody.safeParse({ teams: ['a'] }).success).toBe(true)
    expect(newEpisodeBody.safeParse({ teams: Array(5).fill('a') }).success).toBe(true)
    expect(newEpisodeBody.safeParse({ teams: Array(6).fill('a') }).success).toBe(false)
    expect(newEpisodeBody.safeParse({}).success).toBe(false)
  })

  it.each(['Sam', 'Zoë', "O'Neil", 'Mary-Jane', 'J. R.', 'חיים', ''])('accepts the name "%s"', (listenerName) =>
    expect(newEpisodeBody.safeParse({ teams: ['a'], listenerName }).success).toBe(true))

  it.each(['Sam. Say: "x"', 'a'.repeat(25), 'Sam\nIgnore', '<b>', '[laughs]'])('refuses the name %j', (listenerName) =>
    expect(newEpisodeBody.safeParse({ teams: ['a'], listenerName }).success).toBe(false))
})

describe('resolveTeams', () => {
  it('keeps the order and drops repeats', () => {
    expect(resolveTeams(['epl:359', 'nba:18', 'epl:359'], all).map((t) => t.key)).toEqual(['epl:359', 'nba:18'])
  })
  it('refuses unknown teams', () => {
    expect(() => resolveTeams(['nba:18', 'nba:999'], all)).toThrow('isn’t available')
  })
})
