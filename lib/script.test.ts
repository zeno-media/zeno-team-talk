import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildInput,
  parseScript,
  unsupportedScores,
  withoutCues,
  wordCount,
  WORDS,
  writeScript,
  type Script,
} from '@/supabase/functions/_shared/script'
import type { TeamFacts } from '@/supabase/functions/_shared/sports'

const facts: TeamFacts[] = [
  {
    team: 'New York Knicks', league: 'NBA', season: '2026-27', phase: 'in season', record: '15-14', recordFormat: 'wins-losses',
    standing: '3rd', resultsNote: null, upcoming: [],
    recentResults: [{ date: 'Monday, December 21, 2026', opponent: 'Cavaliers', homeAway: 'away', outcome: 'lost', teamScore: '100', opponentScore: '107' }],
    headlines: [{ date: 'Monday, December 21, 2026', headline: 'Jazz (7-23) visit', summary: 'Arsenal sit 11-4-1.' }],
  },
]

const say = (text: string, words = 0): Script => ({
  title: 'T',
  description: 'D',
  quarters: Array.from({ length: 4 }, (_, i) => ({
    title: `Part ${i + 1}`,
    lines: [
      { host: 'mack' as const, text: i === 0 ? text : 'Go.' },
      ...(words ? [{ host: 'jo' as const, text: Array(Math.round(words / 4)).fill('word').join(' ') }] : []),
    ],
  })),
})

describe('parseScript', () => {
  it('keeps known cues, removes other brackets and markdown', () => {
    const s = parseScript(say('[Excited] **What** a game! [crowd roars] Yes.'))
    expect(s.quarters[0].lines[0].text).toBe('[excited] What a game! Yes.')
    expect(withoutCues('[laughs] Hello [sighs], you')).toBe('Hello, you')
  })

  it('drops unknown hosts and empty lines', () => {
    const s = say('Hi')
    s.quarters[0].lines.push({ host: 'bob' as never, text: 'I sneak in' }, { host: 'jo', text: '[laughs]' })
    expect(parseScript(s).quarters[0].lines).toEqual([{ host: 'mack', text: 'Hi' }])
  })

  it('refuses incomplete scripts', () => {
    expect(() => parseScript(null)).toThrow('incomplete')
    expect(() => parseScript({ ...say('Hi'), quarters: say('Hi').quarters.slice(1) })).toThrow('incomplete')
    expect(() => parseScript({ ...say('Hi'), quarters: say('Hi').quarters.map(() => ({ title: '', lines: [] })) })).toThrow('incomplete')
  })

  it('fills in missing titles', () => {
    const s = parseScript({ quarters: say('Hi').quarters.map((q) => ({ ...q, title: '' })) })
    expect(s.title).toBeTruthy()
    expect(s.quarters[2].title).toBe('Quarter 3')
  })

  it('counts spoken words only', () => {
    expect(wordCount(say('[excited] one two three'))).toBe(6)
  })
})

describe('unsupportedScores', () => {
  it.each([
    'They lost 107 to 100.',
    'It ended 100-107.',
    'They are 15 and 14 now.',
    'Utah is 7 and 23.',
    'Arsenal have 11 wins, 4 draws and 1 loss.',
    'No numbers at all.',
    'It is the 2026-27 season.',
  ])('accepts: %s', (text) => expect(unsupportedScores(say(text), facts)).toEqual([]))

  it.each([
    ['They lost 108 to 100.', '108 to 100'],
    ['They won 3-2.', '3-2'],
    ['They are 16 and 14 now.', '16 and 14'],
  ])('catches: %s', (text, bad) => expect(unsupportedScores(say(text), facts)).toEqual([bad]))
})

describe('buildInput', () => {
  it('names the day, the teams and the listener', () => {
    const now = new Date('2026-12-22T18:00:00Z')
    expect(buildInput(facts, { now, listenerName: 'Sam' })).toMatch(/Tuesday, December 22, 2026[\s\S]*"Sam"[\s\S]*New York Knicks \(NBA\)/)
    expect(buildInput(facts, { now })).toContain('do not know')
  })
})

describe('writeScript', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  function writer(...answers: (Script | number | string)[]) {
    const bodies: { input: { role: string; content: string }[]; model: string }[] = []
    const fn = vi.fn(async (_url: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)))
      const a = answers[Math.min(bodies.length, answers.length) - 1]
      if (typeof a === 'number') return new Response('busy', { status: a })
      const text = typeof a === 'string' ? a : JSON.stringify(a)
      return Response.json({ output: [{ type: 'reasoning' }, { content: [{ type: 'output_text', text }] }] })
    })
    const run = async () => {
      const p = writeScript(facts, { apiKey: 'k', fetch: fn as unknown as typeof fetch }).catch((e: Error) => e)
      await vi.runAllTimersAsync()
      return p
    }
    return { run, bodies }
  }
  const good = say('Lost 107 to 100.', WORDS.target)

  it('takes a good first draft', async () => {
    const { run, bodies } = writer(good)
    expect(await run()).toMatchObject({ title: 'T' })
    expect(bodies).toHaveLength(1)
  })

  it('asks for a rewrite when it is short or a score is wrong', async () => {
    const { run, bodies } = writer(say('Lost 107 to 100.', 300), say('Lost 99 to 98.', WORDS.target), good)
    expect(await run()).toMatchObject({ title: 'T' })
    expect(bodies).toHaveLength(3)
    expect(bodies[1].input.at(-1)?.content).toMatch(/Add about \d+ words/)
    expect(bodies[2].input.at(-1)?.content).toContain('99 to 98')
  })

  it('settles for slightly short, never for a wrong score or a very short one', async () => {
    expect(await writer(say('Hi.', WORDS.min - 60)).run()).toMatchObject({ title: 'T' })
    expect(await writer(say('Lost 99 to 98.', WORDS.target)).run()).toMatchObject({ message: expect.stringContaining('score wrong') })
    expect(await writer(say('Hi.', 200)).run()).toMatchObject({ message: expect.stringContaining('right length') })
  })

  it('retries a 5xx once, and never a 4xx', async () => {
    const flaky = writer(503, good)
    expect(await flaky.run()).toMatchObject({ title: 'T' })
    expect(flaky.bodies).toHaveLength(2)
    const down = writer(503)
    expect(await down.run()).toMatchObject({ message: 'The script writer answered 503' })
    expect(down.bodies).toHaveLength(2)
    const denied = writer(401)
    expect(await denied.run()).toBeInstanceOf(Error)
    expect(denied.bodies).toHaveLength(1)
  })

  it('reports broken JSON as an incomplete script', async () => {
    expect(await writer('{"title":').run()).toMatchObject({ message: 'The script came back incomplete' })
  })
})
