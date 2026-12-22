/**
 * Zeno MCP client: the podcast tools this app uses, called from the server.
 *
 * The same MCP server an AI assistant connects to (see .mcp.json), signed in
 * with a project key instead of a person. Shared by Next.js (Node) and the
 * worker (Deno), so it has no dependencies.
 *
 * MCP server: https://podcast-mcp.zenomedia.com/mcp
 * Key:        https://podcast-mcp.zenomedia.com/api-key (full access: it publishes and deletes)
 */
import { Buffer } from 'node:buffer'

export const ZENO_MCP_URL = 'https://podcast-mcp.zenomedia.com/mcp'
const PROTOCOL = '2025-06-18'
const TIMEOUT_MS = 60_000
const RETRY_AFTER_MS = 1000

export interface NewPodcast {
  title: string
  description: string
  summary?: string
  author?: string
  /** Both are published in the feed. */
  ownerName: string
  ownerEmail: string
  categories: string[]
  language: string
  link?: string
  explicit?: boolean
}

export interface NewEpisode {
  title: string
  description: string
  summary?: string
  explicit?: boolean
}

export class ZenoError extends Error {
  readonly code?: string
  readonly hint?: string
  /** Worth another try: Zeno was unreachable or busy. */
  readonly temporary: boolean

  constructor(message: string, opts: { code?: string; hint?: string; temporary?: boolean } = {}) {
    super(message)
    this.name = 'ZenoError'
    this.code = opts.code
    this.hint = opts.hint
    this.temporary = opts.temporary ?? false
  }
}

/** For deleting: what is already gone needs no more work. */
export function ignoreNotFound(e: unknown) {
  if (!(e instanceof ZenoError && e.code === 'NOT_FOUND')) throw e
}

/** Upload statuses Zeno reports once the work is over. */
export function uploadOutcome(status: unknown): 'done' | 'failed' | 'running' {
  const s = String(status ?? '').toLowerCase()
  if (['success', 'succeeded', 'completed', 'complete', 'done', 'finished', 'ready'].includes(s)) return 'done'
  if (['failure', 'failed', 'error', 'errored', 'cancelled', 'canceled', 'revoked'].includes(s)) return 'failed'
  return 'running'
}

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)

function parse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text.trim()
  }
}

/** The reply is JSON, or an event stream whose last message is the answer. */
function rpcReply(text: string): Json {
  const event = text.split('\n').filter((l) => l.startsWith('data:')).pop()
  const reply = parse(text.trimStart().startsWith('{') || !event ? text : event.slice(5))
  if (!isObject(reply)) throw new ZenoError('Zeno sent an answer this app can’t read', { temporary: true })
  return reply
}

/** Looks for the first of `names` in a tool's result, or in an object inside it. A bare string is the value itself. */
export function pick(result: unknown, ...names: string[]): string | undefined {
  if (typeof result === 'string') return result || undefined
  if (!isObject(result)) return undefined
  for (const level of [result, ...Object.values(result).filter(isObject)]) {
    for (const name of names) {
      const v = level[name]
      if ((typeof v === 'string' && v) || typeof v === 'number') return String(v)
    }
  }
  return undefined
}

export function createZenoClient(config: { apiKey: string; projectId?: string; fetch?: typeof fetch; retryAfterMs?: number }) {
  if (!config.apiKey) throw new Error('Zeno API key is missing (ZENO_API_KEY)')
  const send = config.fetch ?? fetch
  let id = 0

  async function callOnce(tool: string, args: Json): Promise<unknown> {
    let res: Response
    let text: string
    try {
      res = await send(ZENO_MCP_URL, {
        method: 'POST',
        headers: {
          'x-api-key': config.apiKey,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': PROTOCOL,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: ++id,
          method: 'tools/call',
          params: { name: tool, arguments: { ...args, ...(config.projectId ? { projectId: Number(config.projectId) } : {}) } },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      text = await res.text()
    } catch (e) {
      throw new ZenoError(`Could not reach Zeno (${e instanceof Error ? e.message : e})`, { temporary: true })
    }
    if (!res.ok) {
      const body = parse(text)
      const err = isObject(body) && isObject(body.error) ? body.error : {}
      throw new ZenoError(pick(err, 'message') ?? `Zeno answered ${res.status}`, {
        code: pick(err, 'code'),
        temporary: res.status === 429 || res.status >= 500,
      })
    }
    const reply = rpcReply(text)
    if (isObject(reply.error)) throw new ZenoError(pick(reply.error, 'message') ?? `${tool} failed`)

    const result = isObject(reply.result) ? reply.result : {}
    const content = Array.isArray(result.content) ? (result.content as Json[]) : []
    const value = result.structuredContent ?? parse(String(content.find((c) => c.type === 'text')?.text ?? ''))
    if (result.isError) {
      const err = isObject(value) && isObject(value.error) ? value.error : value
      throw new ZenoError(pick(err, 'message') ?? `${tool} failed`, isObject(err) ? { code: pick(err, 'code'), hint: pick(err, 'hint') } : {})
    }
    return value
  }

  /** `retry` only for calls that are safe to repeat: reads, and creates with an idempotencyKey. */
  async function call(tool: string, args: Json, opts: { retry?: boolean } = {}): Promise<unknown> {
    try {
      return await callOnce(tool, args)
    } catch (e) {
      if (!opts.retry || !(e instanceof ZenoError && e.temporary)) throw e
      await new Promise((r) => setTimeout(r, config.retryAfterMs ?? RETRY_AFTER_MS))
      return callOnce(tool, args)
    }
  }

  /**
   * Publishing and deleting take two calls: the first changes nothing and
   * returns a preview with a token, the second does it. The MCP asks for the
   * person's agreement in between, so only call these for something the fan
   * just chose: turning the feed on or off, or deleting an episode.
   */
  async function confirmed(tool: string, args: Json) {
    const confirmationToken = pick(await call(tool, args), 'confirmationToken')
    if (!confirmationToken) throw new ZenoError(`${tool} did not ask for confirmation as expected`)
    return call(tool, { ...args, confirmationToken })
  }

  function need(value: string | undefined, what: string) {
    if (!value) throw new ZenoError(`Zeno did not return ${what}`)
    return value
  }

  return {
    /** Returns the new podcast's key. The same `idempotencyKey` never makes a second one. */
    async createPodcast(podcast: NewPodcast, cover: { data: Uint8Array; type: string }, idempotencyKey: string) {
      const args = {
        type: 'classic',
        ...podcast,
        logoBase64: Buffer.from(cover.data).toString('base64'),
        logoMimeType: cover.type,
        idempotencyKey,
      }
      return need(pick(await call('createPodcast', args, { retry: true }), 'podcastKey', 'key'), 'a podcast key')
    },

    async getRssFeedUrl(podcastKey: string) {
      const feed = await call('getRssFeed', { podcastKey }, { retry: true })
      return isObject(feed) ? pick(feed, 'rssFeed') : undefined
    },

    deletePodcast: (podcastKey: string) => confirmed('deletePodcast', { podcastKey }),

    /** Makes an unpublished draft and returns its key. */
    async createEpisode(podcastKey: string, episode: NewEpisode, idempotencyKey: string) {
      const made = await call('createPodcastEpisode', { podcastKey, episode, idempotencyKey }, { retry: true })
      return need(pick(made, 'episodeKey', 'key'), 'an episode key')
    },

    /** Returns a task to follow with `uploadStatus`. The MCP takes files up to about 12 MB this way. */
    async uploadEpisodeAudio(podcastKey: string, episodeKey: string, mp3: ArrayBuffer) {
      const fileBase64 = Buffer.from(mp3).toString('base64')
      const task = await call('uploadPodcastEpisodeFile', { podcastKey, episodeKey, fileBase64, fileMimeType: 'audio/mpeg' })
      return need(pick(task, 'taskId', 'task_id'), 'an upload task')
    },

    async uploadStatus(taskId: string) {
      const task = await call('getPodcastEpisodeUploadTask', { taskId }, { retry: true })
      return uploadOutcome(pick(task, 'status'))
    },

    publishEpisode: (podcastKey: string, episodeKey: string) => confirmed('publishPodcastEpisode', { podcastKey, episodeKey }),

    deleteEpisode: (podcastKey: string, episodeKey: string) => confirmed('deletePodcastEpisode', { podcastKey, episodeKey }),
  }
}

export type ZenoClient = ReturnType<typeof createZenoClient>
