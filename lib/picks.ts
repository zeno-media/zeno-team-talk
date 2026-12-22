import { z } from 'zod'
import { HttpError } from '@/lib/errors'
import type { Team } from '@/lib/types'

export const MAX_TEAMS = 5

export const newEpisodeBody = z.object({
  teams: z
    .array(z.string().max(40))
    .min(1, 'Pick at least one team')
    .max(MAX_TEAMS, `Pick up to ${MAX_TEAMS} teams`),
  listenerName: z
    .string()
    .trim()
    .max(24, 'Use a shorter name (24 letters at most)')
    // The hosts read it out, so it must be just a name.
    .regex(/^[\p{L}\p{M}' .-]*$/u, 'Use only letters in your name')
    .optional(),
})

/** Turns picked keys into teams from our own list: names and colors never come from the browser. */
export function resolveTeams(keys: string[], all: Team[]): Team[] {
  return [...new Set(keys)].map((key) => {
    const team = all.find((t) => t.key === key)
    if (!team) throw new HttpError(400, 'One of those teams isn’t available right now. Pick it again.')
    return team
  })
}
