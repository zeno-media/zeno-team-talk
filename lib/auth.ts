import 'server-only'
import type { User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { HttpError } from '@/lib/errors'
import { assertEpisodeOwner } from '@/lib/auth-check'
import type { EpisodeRow } from '@/lib/types'

export async function currentUser(): Promise<User | null> {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  return data.user
}

export async function requireUser(): Promise<User> {
  const user = await currentUser()
  if (!user) throw new HttpError(401, 'Sign in first')
  return user
}

export async function requireEpisodeOwner(episodeId: string) {
  const user = await requireUser()
  if (!/^[0-9a-f-]{36}$/i.test(episodeId)) throw new HttpError(404, 'Episode not found')
  const db = createAdminClient()
  const { data } = await db.from('sports_episodes').select('*').eq('id', episodeId).maybeSingle<EpisodeRow>()
  assertEpisodeOwner(data, user.id)
  return { user, episode: data, db }
}
