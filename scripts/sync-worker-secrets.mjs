// Pushes the team-talk-worker's settings from .env.local into Supabase Vault.
// Usage: npm run sync:secrets   (never prints secret values)
import { createClient } from '@supabase/supabase-js'

const need = ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'WORKER_SECRET', 'OPENAI_API_KEY', 'ELEVENLABS_API_KEY']
const missing = need.filter((k) => !process.env[k])
if (missing.length) {
  console.error(`Missing in .env.local: ${missing.join(', ')}`)
  process.exit(1)
}

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
})

const settings = {
  worker_secret: process.env.WORKER_SECRET,
  // Where pg_cron and the worker itself reach the worker.
  worker_url:
    process.env.WORKER_URL ||
    `${process.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/team-talk-worker`,
  openai_api_key: process.env.OPENAI_API_KEY,
  openai_model: process.env.OPENAI_MODEL,
  elevenlabs_api_key: process.env.ELEVENLABS_API_KEY,
  elevenlabs_model: process.env.ELEVENLABS_MODEL,
  voice_mack: process.env.VOICE_MACK,
  voice_jo: process.env.VOICE_JO,
  zeno_api_key: process.env.ZENO_API_KEY,
  zeno_project_id: process.env.ZENO_PROJECT_ID,
}

for (const [name, value] of Object.entries(settings)) {
  const { error } = await db.rpc('set_team_talk_secret', { secret_name: name, secret_value: value ?? '' })
  if (error) {
    console.error(`${name}: failed (${error.message})`)
    process.exit(1)
  }
  console.log(`${name}: ${value ? 'saved' : 'not set, using the default'}`)
}
