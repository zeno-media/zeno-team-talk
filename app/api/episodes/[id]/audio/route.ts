import { NextResponse, type NextRequest } from 'next/server'
import { requireEpisodeOwner } from '@/lib/auth'
import { handle, HttpError } from '@/lib/http'

const LINK_SECONDS = 60 * 60

/** Sends the owner to a signed link that expires. `?download=1` saves the file instead of playing it. */
export const GET = handle(async (req: NextRequest, { params }: RouteContext<'/api/episodes/[id]/audio'>) => {
  const { episode, db } = await requireEpisodeOwner((await params).id)
  if (episode.status !== 'ready' || !episode.audio_path) throw new HttpError(404, 'This episode has no audio yet')
  const name = (episode.title ?? 'team-talk').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'team-talk'
  const { data, error } = await db.storage
    .from('sports-audio')
    .createSignedUrl(episode.audio_path, LINK_SECONDS, req.nextUrl.searchParams.has('download') ? { download: `${name}.mp3` } : {})
  if (error) throw error
  return NextResponse.redirect(data.signedUrl, { status: 302, headers: { 'cache-control': 'private, no-store' } })
})
