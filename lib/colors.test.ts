import { describe, expect, it } from 'vitest'
import { contrast, readableOn, trimFor } from '@/lib/colors'

describe('team colors', () => {
  it('measures contrast', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21)
    expect(contrast('#123456', '#123456')).toBe(1)
  })

  it('always finds readable text, for any color', () => {
    for (let r = 0; r < 256; r += 15)
      for (let g = 0; g < 256; g += 15)
        for (let b = 0; b < 256; b += 15) {
          const c = `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`
          if (contrast(c, readableOn(c)) < 4.3) throw new Error(`${c}: ${contrast(c, readableOn(c))}`)
        }
    expect(readableOn('#ffffff')).not.toBe('#ffffff')
    expect(readableOn('#000000')).toBe('#ffffff')
  })

  it('swaps a trim that would vanish', () => {
    expect(trimFor('#1d428a', '#f58426')).toBe('#f58426')
    expect(trimFor('#ffffff', '#fefefe')).toBe(readableOn('#ffffff'))
    expect(trimFor('#000000', '#000000')).toBe('#ffffff')
  })
})
