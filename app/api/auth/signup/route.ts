import { NextResponse } from 'next/server'
import { z } from 'zod'
import { handle, HttpError } from '@/lib/http'
import { createAdminClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'

const body = z.object({
  email: z.email('Enter a valid email address').max(254),
  password: z.string().min(8, 'Use at least 8 characters for your password').max(72),
})

/**
 * Creates an account that is already confirmed, so the new user can sign in
 * with their password straight away. Demo trade-off: nobody checks that the
 * email belongs to whoever signs up (there is no confirmation email).
 */
export const POST = handle(async (req: Request) => {
  const { email, password } = body.parse(await req.json().catch(() => ({})))
  const { error } = await createAdminClient().auth.admin.createUser({ email, password, email_confirm: true })
  if (error) {
    if (error.code === 'email_exists' || /already (been )?registered/i.test(error.message)) {
      throw new HttpError(409, 'There’s already an account with that email. Sign in instead.')
    }
    if (error.code === 'weak_password') throw new HttpError(400, error.message)
    throw new HttpError(500, error.message)
  }
  return NextResponse.json({ created: true }, { status: 201 })
})
