import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { EpisodeScreen } from '@/components/episode-screen'
import { SiteFooter, SiteHeader } from '@/components/site'
import { requireEpisodeOwner } from '@/lib/auth'
import { HttpError } from '@/lib/errors'
import { toEpisodeView } from '@/lib/types'

export const metadata: Metadata = { title: 'Episode' }

export default async function EpisodePage({ params }: PageProps<'/episodes/[id]'>) {
  const { id } = await params
  const { episode } = await requireEpisodeOwner(id).catch((e) => {
    if (e instanceof HttpError) notFound()
    throw e
  })
  return (
    <>
      <SiteHeader signedIn />
      <main className="mx-auto w-full max-w-4xl px-4 pt-4 sm:px-6">
        <Link href="/episodes" className="link inline-flex min-h-11 items-center">
          All my episodes
        </Link>
        <EpisodeScreen initial={toEpisodeView(episode)} />
      </main>
      <SiteFooter />
    </>
  )
}
