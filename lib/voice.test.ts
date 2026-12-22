import { describe, expect, it, vi } from 'vitest'
import type { Script, ScriptLine } from '@/supabase/functions/_shared/script'
import { DEFAULT_VOICES, MAX_CHARS, speak, splitForVoice, VoiceAccountError } from '@/supabase/functions/_shared/voice'

const script = (...quarters: ScriptLine[][]): Script => ({
  title: 'T', description: '', quarters: quarters.map((lines, i) => ({ title: `Q${i}`, lines })),
})
const line = (text: string, host: ScriptLine['host'] = 'mack'): ScriptLine => ({ host, text })
const letters = (s: string) => s.replace(/\s+/g, '')
const chars = (lines: ScriptLine[]) => lines.reduce((n, l) => n + l.text.length, 0)

describe('splitForVoice', () => {
  it('makes one part per quarter when they fit', () => {
    const parts = splitForVoice(script([line('a'), line('b', 'jo')], [line('c')], [line('d')], [line('e')]))
    expect(parts.map((p) => p.quarter)).toEqual([0, 1, 2, 3])
    expect(parts[0].lines).toHaveLength(2)
  })

  it('stays under the limit without losing text or mixing quarters', () => {
    const s = script(
      Array.from({ length: 9 }, (_, i) => line(`Line ${i}. ${'word '.repeat(60)}end!`, i % 2 ? 'jo' : 'mack')),
      [line('A sentence here. '.repeat(300).trim())],
      [line('x'.repeat(MAX_CHARS * 2 + 5))],
      [line('Bye.')],
    )
    const parts = splitForVoice(s)
    expect(parts.length).toBeGreaterThan(4)
    for (const p of parts) expect(chars(p.lines)).toBeLessThanOrEqual(MAX_CHARS)
    s.quarters.forEach((q, i) => {
      const spoken = parts.filter((p) => p.quarter === i).flatMap((p) => p.lines)
      expect(letters(spoken.map((l) => l.text).join(''))).toBe(letters(q.lines.map((l) => l.text).join('')))
    })
    expect(parts.map((p) => p.quarter)).toEqual(parts.map((p) => p.quarter).sort())
  })
})

describe('speak', () => {
  it('sends each line with its host’s voice', async () => {
    const fn = vi.fn(async (...args: [url: unknown, init?: RequestInit]) => new Response(new Uint8Array(args.length ? [1, 2] : [])))
    const out = await speak([line('Hi'), line('Yo', 'jo')], { apiKey: 'k', voices: { jo: 'custom' }, fetch: fn as unknown as typeof fetch })
    expect([...out]).toEqual([1, 2])
    expect(JSON.parse(String(fn.mock.calls[0][1]?.body)).inputs).toEqual([
      { text: 'Hi', voice_id: DEFAULT_VOICES.mack },
      { text: 'Yo', voice_id: 'custom' },
    ])
  })

  it('reports the status, not the service’s raw answer', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fn = async () => new Response('private detail', { status: 500 })
    await expect(speak([line('Hi')], { apiKey: 'k', fetch: fn as unknown as typeof fetch })).rejects.toThrow(/^The voice service answered 500$/)
    log.mockRestore()
  })

  it('says when the account is the problem, so the worker stops trying', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const answer = (body: string) => (async () => new Response(body, { status: 401 })) as unknown as typeof fetch
    const quota = speak([line('Hi')], { apiKey: 'k', fetch: answer('{"detail":{"code":"quota_exceeded"}}') })
    await expect(quota).rejects.toThrow(new VoiceAccountError('The voice service is out of credits'))
    await expect(speak([line('Hi')], { apiKey: 'k', fetch: answer('{}') })).rejects.toBeInstanceOf(VoiceAccountError)
    log.mockRestore()
  })
})
