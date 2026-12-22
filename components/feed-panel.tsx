'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/api-client'

export function FeedPanel({ on, rssUrl }: { on: boolean; rssUrl: string | null }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  async function change(method: 'POST' | 'DELETE') {
    if (method === 'DELETE' && !window.confirm('Turn off your feed? The podcast is deleted and its link stops working. Your episodes stay here.')) return
    setBusy(true)
    setError(null)
    try {
      await api('/api/feed', { method })
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
    }
    setBusy(false)
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(rssUrl!)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Copying is blocked in this browser. Select the link and copy it yourself.')
    }
  }

  return (
    <section aria-labelledby="feed" className="mt-14 rounded-lg bg-green px-5 py-7 text-white sm:px-8">
      <h2 id="feed" className="varsity text-2xl sm:text-3xl">
        {on ? 'Your feed is on' : 'Listen in your podcast app'}
      </h2>
      <p className="mt-3 max-w-2xl text-lg">
        {on
          ? 'Add this link in your podcast app. New episodes show up there by themselves. Anyone with the link can listen.'
          : 'Turn on your own feed, hosted by Zeno, and every episode lands in your podcast app. Feeds are public: anyone with the link can listen, and it includes the name you gave the hosts.'}
      </p>
      <div className="on-dark mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        {on && rssUrl && (
          <>
            <input readOnly aria-label="Feed link" value={rssUrl} onFocus={(e) => e.target.select()} className="input sm:max-w-md" />
            <button type="button" className="btn-gold" onClick={copy}>
              {copied ? 'Copied' : 'Copy link'}
            </button>
          </>
        )}
        {on ? (
          <button type="button" className="min-h-11 px-2 font-bold underline underline-offset-4" disabled={busy} onClick={() => change('DELETE')}>
            {busy ? 'Turning off…' : 'Turn off'}
          </button>
        ) : (
          <button type="button" className="btn-gold" disabled={busy} onClick={() => change('POST')}>
            {busy ? 'Setting it up…' : 'Turn on my feed'}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-4 font-bold text-gold">
          {error}
        </p>
      )}
    </section>
  )
}
