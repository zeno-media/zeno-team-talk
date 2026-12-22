import { describe, expect, it, vi } from 'vitest'
import { createZenoClient, ignoreNotFound, pick, uploadOutcome, ZENO_MCP_URL, ZenoError } from '@/supabase/functions/_shared/zeno'

type Answer = { status?: number; body: unknown } | Error

/** A tool's reply, as the Zeno MCP sends it. */
const tool = (value: unknown, isError = false): Answer => ({
  body: { jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(value) }], isError } },
})
const toolError = (code: string, message: string): Answer => ({
  body: { result: { content: [{ type: 'text', text: `Error [${code}]` }], isError: true, structuredContent: { error: { code, message } } } },
})

function setup(...answers: Answer[]) {
  const calls: { url: string; headers: Record<string, string>; name: string; args: Record<string, unknown> }[] = []
  const fn = vi.fn(async (url: string, init: RequestInit) => {
    const { params } = JSON.parse(String(init.body))
    calls.push({ url, headers: init.headers as Record<string, string>, name: params.name, args: params.arguments })
    const a = answers[Math.min(calls.length, answers.length) - 1]
    if (a instanceof Error) throw a
    return new Response(typeof a.body === 'string' ? a.body : JSON.stringify(a.body), { status: a.status ?? 200 })
  })
  return { calls, zeno: createZenoClient({ apiKey: 'secret', projectId: '23', fetch: fn as unknown as typeof fetch, retryAfterMs: 0 }) }
}

const podcast = { title: 'T', description: 'D', ownerName: 'O', ownerEmail: 'o@example.com', categories: ['Sports'], language: 'en' }
const cover = { data: new TextEncoder().encode('img'), type: 'image/jpeg' }

describe('creating', () => {
  it('makes a podcast with the MCP’s createPodcast tool', async () => {
    const { zeno, calls } = setup(tool({ podcastKey: 'p1', podcast: { title: 'T' } }))
    expect(await zeno.createPodcast(podcast, cover, 'once')).toBe('p1')
    expect(calls[0]).toMatchObject({
      url: ZENO_MCP_URL,
      headers: { 'x-api-key': 'secret' },
      name: 'createPodcast',
      args: { ...podcast, type: 'classic', projectId: 23, logoBase64: 'aW1n', logoMimeType: 'image/jpeg', idempotencyKey: 'once' },
    })
  })

  it('tries again with the same key when Zeno can’t be reached', async () => {
    const { zeno, calls } = setup(new Error('offline'), tool({ key: 'e1' }))
    expect(await zeno.createEpisode('p', { title: 'x', description: 'y' }, 'once')).toBe('e1')
    expect(calls.map((c) => c.args.idempotencyKey)).toEqual(['once', 'once'])
  })

  it('never repeats an upload', async () => {
    const { zeno, calls } = setup({ status: 502, body: 'bad gateway' })
    await expect(zeno.uploadEpisodeAudio('p', 'e', new ArrayBuffer(2))).rejects.toThrow('Zeno answered 502')
    expect(calls).toHaveLength(1)
  })
})

describe('publishing and deleting', () => {
  it.each([
    ['publishPodcastEpisode', (z: ReturnType<typeof createZenoClient>) => z.publishEpisode('p', 'e'), { podcastKey: 'p', episodeKey: 'e' }],
    ['deletePodcastEpisode', (z: ReturnType<typeof createZenoClient>) => z.deleteEpisode('p', 'e'), { podcastKey: 'p', episodeKey: 'e' }],
    ['deletePodcast', (z: ReturnType<typeof createZenoClient>) => z.deletePodcast('p'), { podcastKey: 'p' }],
  ] as const)('%s sends the preview’s token back', async (name, act, args) => {
    const { zeno, calls } = setup(tool({ confirmationToken: 'tok' }), tool({ ok: true }))
    await act(zeno)
    expect(calls.map((c) => c.name)).toEqual([name, name])
    expect(calls[0].args).toEqual({ ...args, projectId: 23 })
    expect(calls[1].args).toEqual({ ...args, projectId: 23, confirmationToken: 'tok' })
  })

  it('treats something already deleted as done, but not other errors', async () => {
    await expect(setup(toolError('NOT_FOUND', 'gone')).zeno.deletePodcast('p').catch(ignoreNotFound)).resolves.toBeUndefined()
    await expect(setup(toolError('FORBIDDEN', 'no')).zeno.deletePodcast('p').catch(ignoreNotFound)).rejects.toThrow('no')
  })
})

describe('answers', () => {
  it('reads tool errors, protocol errors and refused keys', async () => {
    const error = async (a: Answer) => (await setup(a).zeno.getRssFeedUrl('p').catch((e) => e)) as ZenoError
    expect(await error(toolError('LIMIT', 'Too many podcasts'))).toMatchObject({ code: 'LIMIT', message: 'Too many podcasts', temporary: false })
    expect(await error({ body: { error: { code: -32602, message: 'Unknown tool' } } })).toMatchObject({ message: 'Unknown tool' })
    expect(await error({ status: 401, body: { error: { code: 'UNAUTHORIZED', message: 'Bad key' } } })).toMatchObject({ code: 'UNAUTHORIZED', message: 'Bad key' })
    expect(await error({ body: '<html>' })).toBeInstanceOf(ZenoError)
  })

  it('reads an event stream', async () => {
    const reply = { result: { structuredContent: { rssFeed: 'https://x.test/rss' } } }
    const { zeno } = setup({ body: `event: message\ndata: ${JSON.stringify(reply)}\n\n` })
    expect(await zeno.getRssFeedUrl('p')).toBe('https://x.test/rss')
  })

  it('has no feed address until there is one', async () => {
    expect(await setup(tool({ rssFeed: null, message: 'Not yet' })).zeno.getRssFeedUrl('p')).toBeUndefined()
  })

  it('finds a key at the top, one level down, or as the whole answer', () => {
    expect(pick({ key: 'a', episode: { key: 'b' } }, 'key')).toBe('a')
    expect(pick({ message: 'ok', episode: { key: 'b' } }, 'episodeKey', 'key')).toBe('b')
    expect(pick('c', 'key')).toBe('c')
    expect(pick({}, 'key')).toBeUndefined()
  })

  it('sorts upload statuses', () => {
    expect(['SUCCESS', 'completed', 'FAILURE', 'PROGRESS', ''].map(uploadOutcome)).toEqual(['done', 'done', 'failed', 'running', 'running'])
  })
})
