/** Turns the script into speech with ElevenLabs Text to Dialogue. No dependencies. */
import type { HostId, Script, ScriptLine } from './script.ts'

export const DEFAULT_VOICE_MODEL = 'eleven_v3'
/** ElevenLabs premade voices: Chris and Jessica. */
export const DEFAULT_VOICES: Record<HostId, string> = { mack: 'iP95p4xoKVk53GoZ742B', jo: 'cgSgspJ2msm6clMCkdW9' }

/** ElevenLabs asks for at most 2,000 characters per dialogue request. */
export const MAX_CHARS = 1900
const TIMEOUT_MS = 75_000

/** Trying again right away can't help: the account is out of credits, or the key is refused. */
export class VoiceAccountError extends Error {}

export interface VoicePart {
  quarter: number
  lines: ScriptLine[]
}

function splitLong(line: ScriptLine, max: number): ScriptLine[] {
  const out: string[] = []
  let rest = line.text
  while (rest.length > max) {
    const head = rest.slice(0, max)
    const sentence = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? ')) + 1
    const space = head.lastIndexOf(' ')
    const cut = sentence > 0 ? sentence : space > 0 ? space : max
    out.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest) out.push(rest)
  return out.map((text) => ({ host: line.host, text }))
}

/** One request per quarter, or more for a long one. Parts never mix quarters, so each quarter's start time is exact. */
export function splitForVoice(script: Script, max = MAX_CHARS): VoicePart[] {
  const parts: VoicePart[] = []
  script.quarters.forEach((q, quarter) => {
    let current: ScriptLine[] = []
    let size = 0
    for (const line of q.lines.flatMap((l) => splitLong(l, max))) {
      if (size + line.text.length > max && current.length) {
        parts.push({ quarter, lines: current })
        current = []
        size = 0
      }
      current.push(line)
      size += line.text.length
    }
    if (current.length) parts.push({ quarter, lines: current })
  })
  return parts
}

/** 64 kbps is plenty for speech, and small files keep the worker within its CPU limit. */
export async function speak(
  lines: ScriptLine[],
  opts: { apiKey: string; model?: string; voices?: Partial<Record<HostId, string>>; fetch?: typeof fetch },
): Promise<Uint8Array> {
  const res = await (opts.fetch ?? fetch)('https://api.elevenlabs.io/v1/text-to-dialogue?output_format=mp3_44100_64', {
    method: 'POST',
    headers: { 'xi-api-key': opts.apiKey, 'content-type': 'application/json' },
    body: JSON.stringify({
      model_id: opts.model || DEFAULT_VOICE_MODEL,
      language_code: 'en',
      inputs: lines.map((l) => ({ text: l.text, voice_id: opts.voices?.[l.host] || DEFAULT_VOICES[l.host] })),
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 500)
    console.error('ElevenLabs error', res.status, detail)
    if (detail.includes('quota_exceeded')) throw new VoiceAccountError('The voice service is out of credits')
    if (res.status === 401) throw new VoiceAccountError('The voice service refused the key')
    throw new Error(`The voice service answered ${res.status}`)
  }
  return new Uint8Array(await res.arrayBuffer())
}
