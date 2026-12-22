import { NextResponse, type NextRequest } from 'next/server'
import { safePath } from '@/lib/auth-check'
import { createClient } from '@/lib/supabase/server'

/** Magic-link / OAuth landing: trade the code for a session cookie. */
export async function GET(req: NextRequest) {
  const url = new URL(req.url)
  const code = url.searchParams.get('code')
  const safeNext = safePath(url.searchParams.get('next'))

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) return NextResponse.redirect(new URL(safeNext, url.origin))
  }
  return NextResponse.redirect(new URL('/login?error=link', url.origin))
}
