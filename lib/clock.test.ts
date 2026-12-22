import { describe, expect, it } from 'vitest'
import { clock, quarterAt } from '@/lib/clock'

describe('clock', () => {
  it.each([[0, '0:00'], [9.9, '0:09'], [60, '1:00'], [290.82, '4:50'], [-3, '0:00'], [600, '10:00']])('%d -> %s', (s, text) => expect(clock(s)).toBe(text))
})

describe('quarterAt', () => {
  const starts = [0, 57, 140, 222]
  it.each([[0, 0], [56.9, 0], [57, 1], [56.96, 1], [139, 1], [140, 2], [999, 3]])('%d s is quarter index %d', (t, q) => expect(quarterAt(t, starts)).toBe(q))
  it('copes with no quarters', () => expect(quarterAt(5, [])).toBe(0))
})
