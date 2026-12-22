'use client'
import { useCallback, useSyncExternalStore } from 'react'

const KEY = 'team-talk:picks'
const NONE: string[] = []
const listeners = new Set<() => void>()
let cache: { raw: string | null; value: string[] } = { raw: null, value: NONE }

function read(): string[] {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    return cache.value // storage blocked: remember for this visit only
  }
  if (raw !== cache.raw) {
    let value = NONE
    try {
      const parsed: unknown = JSON.parse(raw ?? '[]')
      if (Array.isArray(parsed)) value = parsed.filter((k): k is string => typeof k === 'string')
    } catch {}
    cache = { raw, value }
  }
  return cache.value
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  window.addEventListener('storage', fn)
  return () => {
    listeners.delete(fn)
    window.removeEventListener('storage', fn)
  }
}

/** The picked team keys, kept in this browser so signing up doesn't lose them. */
export function usePicks(): [string[], (next: string[]) => void] {
  const picks = useSyncExternalStore(subscribe, read, () => NONE)
  const set = useCallback((next: string[]) => {
    const raw = JSON.stringify(next)
    cache = { raw, value: next }
    try {
      localStorage.setItem(KEY, raw)
    } catch {
      cache.raw = null
    }
    listeners.forEach((fn) => fn())
  }, [])
  return [picks, set]
}
