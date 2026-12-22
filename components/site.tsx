import Link from 'next/link'

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 text-ink">
      <svg viewBox="0 0 44 44" aria-hidden="true" className="h-9 w-9 shrink-0">
        <path d="M5 4v37" stroke="#16241c" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M7 6l34 12L7 30z" fill="#0f5a3a" />
        <path d="M7 6l5 1.8v20.4L7 30z" fill="#f6b92b" />
      </svg>
      <span className="varsity text-lg sm:text-xl">Team Talk</span>
    </Link>
  )
}

export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
      <Logo />
      <nav className="flex items-center gap-1 sm:gap-3">
        {signedIn ? (
          <>
            <Link href="/episodes" className="inline-flex min-h-11 items-center px-2 font-bold hover:underline">
              My episodes
            </Link>
            <form action="/auth/signout" method="post">
              <button className="min-h-11 px-2 font-medium text-muted hover:text-ink hover:underline">Sign out</button>
            </form>
          </>
        ) : (
          <Link href="/login" className="btn-quiet">
            Sign in
          </Link>
        )}
      </nav>
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="mt-auto pt-16">
      <div className="stripe" />
      <div className="floor">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm font-medium text-ink sm:px-6 md:flex-row md:justify-between md:gap-10">
          <p className="max-w-xl">
            Scripts and voices are made by AI from public sports data, and can contain mistakes. Not affiliated with any team or league.
          </p>
          <p>
            Open source, with podcast feeds by{' '}
            <a className="font-bold underline underline-offset-4" href="https://podcast-mcp.zenomedia.com/developers/">
              Zeno
            </a>
            .{' '}
            <a className="font-bold underline underline-offset-4" href="https://github.com/zeno-media/zeno-team-talk">
              Get the code
            </a>
          </p>
        </div>
      </div>
    </footer>
  )
}
