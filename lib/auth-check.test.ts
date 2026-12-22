import { describe, expect, it } from 'vitest'
import { assertEpisodeOwner, safePath } from '@/lib/auth-check'
import { HttpError } from '@/lib/errors'

describe('assertEpisodeOwner', () => {
  it('lets the owner through and gives everyone else the same 404', () => {
    expect(() => assertEpisodeOwner({ owner_id: 'a' }, 'a')).not.toThrow()
    for (const ep of [null, { owner_id: 'b' }]) {
      let error: unknown
      try {
        assertEpisodeOwner(ep, 'a')
      } catch (e) {
        error = e
      }
      expect(error).toBeInstanceOf(HttpError)
      expect(error).toMatchObject({ status: 404, message: 'Episode not found' })
    }
  })
})

describe('safePath', () => {
  it.each(['/', '/episodes', '/episodes/1?a=b#c'])('keeps %s', (p) => expect(safePath(p)).toBe(p))

  it.each(['//evil.com', '/\\evil.com', '/\\/evil.com', '/\t/evil.com', '/\n/evil.com', 'https://evil.com', 'javascript:alert(1)', 'episodes', '', null, undefined, ['/a']])(
    'refuses %j',
    (p) => expect(safePath(p)).toBe('/'),
  )

  // A path that only becomes "//host" once normalized is just as dangerous.
  it.each(['/.//evil.com', '/x/..//evil.com', '/%2e//evil.com'])('never returns a protocol-relative path for %j', (p) => {
    const out = safePath(p)
    expect(new URL(out, 'https://site.example').origin).toBe('https://site.example')
  })
})
