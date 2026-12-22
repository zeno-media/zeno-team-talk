import { HttpError } from '@/lib/errors'
import type { EpisodeRow } from '@/lib/types'

/** Pure check, kept apart so it can be unit-tested. 404, not 403: don't reveal others' episodes. */
export function assertEpisodeOwner(
  episode: Pick<EpisodeRow, 'owner_id'> | null,
  userId: string,
): asserts episode is EpisodeRow {
  if (!episode || episode.owner_id !== userId) throw new HttpError(404, 'Episode not found')
}

/** Only paths on this site, so a sign-in link can't send people elsewhere. */
export function safePath(path: unknown, fallback = '/'): string {
  if (typeof path !== 'string' || !path.startsWith('/')) return fallback
  try {
    const url = new URL(path, 'http://internal.invalid')
    // "/x/..//evil.com" stays on this origin here but normalizes to "//evil.com", which would not.
    if (url.origin !== 'http://internal.invalid' || url.pathname.startsWith('//')) return fallback
    return url.pathname + url.search + url.hash
  } catch {
    return fallback
  }
}
