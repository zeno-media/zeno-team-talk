import { SiteFooter, SiteHeader } from '@/components/site'
import { TeamPicker } from '@/components/team-picker'
import { currentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { getTeams } from '@/lib/teams'
import { LEAGUES } from '@/supabase/functions/_shared/sports'

export default async function Home() {
  const user = await currentUser()
  const [teams, fan] = await Promise.all([
    getTeams().catch((e) => (console.error('teams failed to load', e), [])),
    user ? (await createClient()).from('sports_fans').select('listener_name').eq('user_id', user.id).maybeSingle() : null,
  ])

  return (
    <>
      <SiteHeader signedIn={!!user} />
      <main>
        <TeamPicker
          teams={teams}
          leagues={LEAGUES.map(({ id, name }) => ({ id, name }))}
          signedIn={!!user}
          listenerName={fan?.data?.listener_name ?? ''}
        />
      </main>
      <SiteFooter />
    </>
  )
}
