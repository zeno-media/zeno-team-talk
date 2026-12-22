import { readableOn, trimFor } from '@/lib/colors'
import type { Team } from '@/lib/types'

type Colors = Pick<Team, 'abbr' | 'color' | 'altColor'>

/** A felt pennant in the team's colors. Decorative: put the team's name in text next to it. */
export function Pennant({ team, className }: { team: Colors; className?: string }) {
  const ink = readableOn(team.color)
  const size = team.abbr.length <= 2 ? 44 : team.abbr.length === 3 ? 37 : 29
  return (
    <svg viewBox="0 0 200 104" aria-hidden="true" className={className}>
      <path d="M8 6 L194 52 L8 98 Z" fill={team.color} stroke={ink === '#ffffff' ? 'rgb(0 0 0 / .28)' : 'rgb(0 0 0 / .4)'} strokeWidth="1.5" />
      <path d="M8 6 L26 10.45 L26 93.55 L8 98 Z" fill={trimFor(team.color, team.altColor)} />
      <path d="M31 17 L172 52 L31 87 Z" fill="none" stroke={ink} strokeOpacity=".5" strokeWidth="1.5" strokeDasharray="5 4" />
      <text x="38" y={52 + size * 0.36} fontSize={size} fill={ink} fontFamily="var(--font-varsity)">
        {team.abbr}
      </text>
    </svg>
  )
}

export function EmptyPennant({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 104" aria-hidden="true" className={className}>
      <path d="M8 6 L194 52 L8 98 Z" fill="rgb(255 255 255 / .45)" stroke="#6d8074" strokeWidth="2.5" strokeDasharray="8 7" />
    </svg>
  )
}

/** "Knicks, Arsenal and Yankees" */
export function teamList(teams: Pick<Team, 'name'>[]) {
  return new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(teams.map((t) => t.name))
}
