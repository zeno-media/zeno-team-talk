import { describe, expect, it, vi } from 'vitest'
import { createBackend } from '@/supabase/functions/_shared/backend'

function setup(answer: () => Response) {
  const fn = vi.fn(async (...args: [url: string, init: RequestInit]) => (args.length ? answer() : answer()))
  return { fn, db: createBackend({ url: 'https://x.test', key: 'k', bucket: 'b', fetch: fn as unknown as typeof fetch }) }
}

describe('createBackend', () => {
  it('reads one row, with the value escaped', async () => {
    const { fn, db } = setup(() => Response.json([{ feed_state: 'on' }]))
    expect(await db.first('fans', 'feed_state', 'user_id', 'a&b=c')).toEqual({ feed_state: 'on' })
    const [url, init] = fn.mock.calls[0]
    expect(new URL(url).searchParams.get('user_id')).toBe('eq.a&b=c')
    expect(init.headers).toMatchObject({ apikey: 'k', authorization: 'Bearer k' })
    expect(await setup(() => Response.json([])).db.first('fans', '*', 'user_id', 'x')).toBeNull()
  })

  it('updates only the row it is given', async () => {
    const { fn, db } = setup(() => new Response(null, { status: 204 }))
    await db.update('episodes', 'id 1', { status: 'ready' })
    expect(fn.mock.calls[0][0]).toBe('https://x.test/rest/v1/episodes?id=eq.id%201')
    expect(fn.mock.calls[0][1]).toMatchObject({ method: 'PATCH', body: '{"status":"ready"}' })
  })

  it('says what failed', async () => {
    const { db } = setup(() => new Response('nope', { status: 500 }))
    await expect(db.download('a.mp3')).rejects.toThrow('Could not read the audio (500): nope')
  })
})
