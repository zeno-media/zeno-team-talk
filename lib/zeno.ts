import 'server-only'
import { createZenoClient, type ZenoClient } from '@/supabase/functions/_shared/zeno'
import { serverEnv } from '@/lib/env'

export * from '@/supabase/functions/_shared/zeno'

let client: ZenoClient | undefined

/** Zeno MCP client for the project in ZENO_API_KEY. Server only. */
export function zeno(): ZenoClient {
  client ??= createZenoClient({
    apiKey: serverEnv.zenoApiKey(),
    projectId: serverEnv.zenoProjectId(),
  })
  return client
}
