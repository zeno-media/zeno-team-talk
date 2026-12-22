import 'server-only'
import { fetchTeams, type Team } from '@/supabase/functions/_shared/sports'

/** Every team, refreshed once a day. */
export function getTeams(): Promise<Team[]> {
  return fetchTeams(undefined, { next: { revalidate: 86_400 } })
}
