function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing environment variable ${name} (see .env.example)`)
  return value
}

function limit(value: string | undefined, fallback: number) {
  const n = Number(value)
  return value && Number.isInteger(n) && n >= 0 ? n : fallback
}

/** Safe in the browser: only NEXT_PUBLIC_* values. */
export const publicEnv = {
  supabaseUrl: () => required('NEXT_PUBLIC_SUPABASE_URL', process.env.NEXT_PUBLIC_SUPABASE_URL),
  supabaseKey: () =>
    required('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
  siteUrl: () => process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3002',
}

/** Server only. Never import from a client component. */
export const serverEnv = {
  supabaseSecretKey: () => required('SUPABASE_SECRET_KEY', process.env.SUPABASE_SECRET_KEY),
  workerSecret: () => required('WORKER_SECRET', process.env.WORKER_SECRET),
  workerUrl: () =>
    process.env.WORKER_URL || `${publicEnv.supabaseUrl().replace(/\/+$/, '')}/functions/v1/team-talk-worker`,
  episodesPerFan: () => limit(process.env.DAILY_EPISODES_PER_FAN, 3),
  episodesPerApp: () => limit(process.env.DAILY_EPISODES_TOTAL, 50),
  /** Podcast feeds are optional: without a Zeno key the app hides them. */
  feedsEnabled: () => Boolean(process.env.ZENO_API_KEY),
  zenoApiKey: () => required('ZENO_API_KEY', process.env.ZENO_API_KEY),
  zenoProjectId: () => process.env.ZENO_PROJECT_ID || undefined,
  /** Public in every fan's feed, so never a fan's own address. */
  feedOwnerEmail: () => process.env.FEED_OWNER_EMAIL || 'team-talk@example.com',
}
