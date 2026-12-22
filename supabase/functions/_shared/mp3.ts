/** Joins MP3 files without re-encoding, and measures them. No dependencies. */

const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
const RATES_V1 = [44100, 48000, 32000]

type Frame = { size: number; seconds: number }

/** Reads the Layer III frame header at `i`, or returns null when there is none. */
function frameAt(b: Uint8Array, i: number): Frame | null {
  if (i + 4 > b.length || b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) return null
  const version = (b[i + 1] >> 3) & 3 // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
  const layer = (b[i + 1] >> 1) & 3 // 1 = Layer III
  const bitrateIndex = b[i + 2] >> 4
  const rateIndex = (b[i + 2] >> 2) & 3
  if (version === 1 || layer !== 1 || bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return null
  const v1 = version === 3
  const rate = RATES_V1[rateIndex] / (v1 ? 1 : version === 2 ? 2 : 4)
  const kbps = (v1 ? BITRATES_V1 : BITRATES_V2)[bitrateIndex]
  const padding = (b[i + 2] >> 1) & 1
  const samples = v1 ? 1152 : 576
  return { size: Math.floor(((samples / 8) * kbps * 1000) / rate) + padding, seconds: samples / rate }
}

function hasInfoTag(b: Uint8Array, start: number, size: number) {
  // The encoder's "Xing"/"Info" frame holds one file's length, which is wrong once files are joined.
  const end = Math.min(start + size, start + 48)
  for (let i = start + 4; i + 4 <= end; i++) {
    const tag = String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3])
    if (tag === 'Xing' || tag === 'Info') return true
  }
  return false
}

/** Just the audio frames of an MP3 file (no ID3 tags, no info frame) and how long they play. */
export function audioFrames(b: Uint8Array): { bytes: Uint8Array; seconds: number } {
  let i = 0
  if (b.length > 10 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) {
    i = 10 + ((b[6] & 0x7f) << 21) + ((b[7] & 0x7f) << 14) + ((b[8] & 0x7f) << 7) + (b[9] & 0x7f)
  }
  while (i < b.length && !frameAt(b, i)) i++
  const first = frameAt(b, i)
  if (first && hasInfoTag(b, i, first.size)) i += first.size
  const start = i
  let seconds = 0
  for (let f = frameAt(b, i); f && i + f.size <= b.length; f = frameAt(b, i)) {
    seconds += f.seconds
    i += f.size
  }
  if (!seconds) throw new Error('The voice service did not return MP3 audio')
  return { bytes: b.subarray(start, i), seconds }
}

/**
 * Plays the parts back to back as one stream, opening each when its turn comes.
 * Fails unless exactly `total` bytes went through, so a cut-off part can't become an episode.
 */
export function joinStreams(open: (() => Promise<ReadableStream<Uint8Array>>)[], total: number): ReadableStream<Uint8Array> {
  let next = 0
  let sent = 0
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  return new ReadableStream<Uint8Array>({
    async pull(out) {
      for (;;) {
        if (!reader) {
          if (next === open.length) {
            if (sent !== total) throw new Error('Part of the audio is incomplete')
            out.close()
            return
          }
          reader = (await open[next++]()).getReader()
        }
        const { done, value } = await reader.read()
        if (!done) {
          sent += value.length
          out.enqueue(value)
          return
        }
        reader = undefined
      }
    },
    cancel: (reason) => reader?.cancel(reason),
  })
}
