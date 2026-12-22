import { describe, expect, it } from 'vitest'
import { audioFrames, joinStreams } from '@/supabase/functions/_shared/mp3'

const join = (parts: Uint8Array[]) => new Uint8Array(parts.flatMap((p) => [...p]))
const SIZE = 417 // 128 kbps, 44.1 kHz, no padding
const SECONDS = 1152 / 44100

function frame(fill = 0, tag?: string) {
  const f = new Uint8Array(SIZE).fill(fill)
  f.set([0xff, 0xfb, 0x90, 0x00])
  if (tag) f.set(new TextEncoder().encode(tag), 36)
  return f
}
const frames = (n: number, fill = 0) => Array.from({ length: n }, () => frame(fill))
function id3(size: number) {
  const t = new Uint8Array(10 + size).fill(0xff) // looks like frame sync: must be skipped by its length
  t.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, size >> 7, size & 0x7f])
  return t
}

describe('audioFrames', () => {
  it('measures plain audio', () => {
    const { bytes, seconds } = audioFrames(join(frames(10)))
    expect(bytes).toHaveLength(SIZE * 10)
    expect(seconds).toBeCloseTo(SECONDS * 10)
  })

  it.each(['Info', 'Xing'])('drops the ID3 tag, the %s frame and a cut-off last frame', (tag) => {
    const { bytes, seconds } = audioFrames(join([id3(300), frame(0, tag), ...frames(5, 7), frame().subarray(0, 100)]))
    expect(bytes).toHaveLength(SIZE * 5)
    expect(bytes[4]).toBe(7)
    expect(seconds).toBeCloseTo(SECONDS * 5)
  })

  it('counts padded frames', () => {
    const padded = new Uint8Array(SIZE + 1)
    padded.set([0xff, 0xfb, 0x92, 0x00])
    expect(audioFrames(join([padded, ...frames(2)])).bytes).toHaveLength(SIZE * 3 + 1)
  })

  it('refuses anything that is not MP3', () => {
    expect(() => audioFrames(new TextEncoder().encode('{"error":"nope"}'))).toThrow('did not return MP3')
    expect(() => audioFrames(new Uint8Array())).toThrow('did not return MP3')
  })

})

describe('joinStreams', () => {
  const read = async (parts: Uint8Array[], total: number) => {
    const open = parts.map((p) => async () => new Response(p as BodyInit).body!)
    return new Uint8Array(await new Response(joinStreams(open, total)).arrayBuffer())
  }

  it('plays the parts in order, to the sum of their lengths', async () => {
    const a = audioFrames(join([id3(20), frame(0, 'Info'), ...frames(3, 1)]))
    const b = audioFrames(join([frame(0, 'Info'), ...frames(4, 2)]))
    const out = await read([a.bytes, b.bytes], a.bytes.length + b.bytes.length)
    expect(out).toEqual(join([a.bytes, b.bytes]))
    expect(audioFrames(out).seconds).toBeCloseTo(a.seconds + b.seconds)
  })

  it('fails when a part is cut off', async () => {
    await expect(read([frame(), frame().subarray(0, 100)], SIZE * 2)).rejects.toThrow('incomplete')
  })
})
