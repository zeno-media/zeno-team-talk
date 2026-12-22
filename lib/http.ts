import 'server-only'
import { NextResponse } from 'next/server'
import { ZodError } from 'zod'
import { ZenoError } from '@/lib/zeno'

import { HttpError } from '@/lib/errors'

export { HttpError }

/** Wraps a route handler: maps known errors to JSON responses. */
export function handle<Args extends unknown[]>(fn: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await fn(...args)
    } catch (e) {
      return errorResponse(e)
    }
  }
}

export function errorResponse(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status })
  if (e instanceof ZodError) {
    return NextResponse.json({ error: e.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  if (e instanceof ZenoError) {
    console.error('Zeno error', e.code, e.message)
    return NextResponse.json({ error: `Zeno: ${e.message}${e.hint ? ` ${e.hint}` : ''}`, code: e.code }, { status: 502 })
  }
  console.error(e)
  return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
}
