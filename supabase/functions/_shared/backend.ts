/**
 * The few Supabase calls the worker needs, as plain requests. Loading supabase-js
 * takes a good part of the 2 seconds of CPU an Edge Function call may use.
 */

export interface Backend {
  rpc<T>(name: string, args?: Record<string, unknown>): Promise<T>
  /** The first matching row, or null. */
  first<T>(table: string, columns: string, column: string, value: string): Promise<T | null>
  update(table: string, id: string, patch: Record<string, unknown>): Promise<void>
  download(path: string): Promise<Response>
  upload(path: string, body: Uint8Array | ReadableStream<Uint8Array>): Promise<void>
  remove(paths: string[]): Promise<void>
}

export function createBackend(opts: { url: string; key: string; bucket: string; fetch?: typeof fetch }): Backend {
  const send = opts.fetch ?? fetch

  async function call(what: string, path: string, init: RequestInit & { duplex?: 'half' } = {}) {
    const res = await send(`${opts.url}${path}`, {
      signal: AbortSignal.timeout(60_000),
      ...init,
      headers: { apikey: opts.key, authorization: `Bearer ${opts.key}`, ...init.headers },
    })
    if (!res.ok) throw new Error(`Could not ${what} (${res.status}): ${(await res.text()).slice(0, 300)}`)
    return res
  }
  const json = (method: string, body: unknown): RequestInit => ({
    method,
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  })
  const object = (path: string) => `/storage/v1/object/${opts.bucket}/${path}`

  return {
    async rpc<T>(name: string, args: Record<string, unknown> = {}) {
      return (await (await call(`run ${name}`, `/rest/v1/rpc/${name}`, json('POST', args))).json()) as T
    },
    async first<T>(table: string, columns: string, column: string, value: string) {
      const query = new URLSearchParams({ select: columns, [column]: `eq.${value}`, limit: '1' })
      const rows = (await (await call(`read ${table}`, `/rest/v1/${table}?${query}`)).json()) as T[]
      return rows[0] ?? null
    },
    async update(table, id, patch) {
      await call(`save to ${table}`, `/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, json('PATCH', patch))
    },
    download: (path) => call('read the audio', object(path)),
    async upload(path, body) {
      const res = await call('store the audio', object(path), {
        method: 'POST',
        body: body as BodyInit,
        headers: { 'content-type': 'audio/mpeg', 'x-upsert': 'true' },
        duplex: 'half',
      })
      await res.body?.cancel()
    },
    async remove(paths) {
      const res = await call('remove old audio', `/storage/v1/object/${opts.bucket}`, json('DELETE', { prefixes: paths }))
      await res.body?.cancel()
    },
  }
}
