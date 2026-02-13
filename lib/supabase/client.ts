import { createBrowserClient as createSupabaseBrowserClient } from "@supabase/ssr"
import type { SupabaseClient } from "@supabase/supabase-js"

// Singleton instance to prevent multiple GoTrueClient instances
let browserClientInstance: SupabaseClient | null = null

export function createClient() {
  if (browserClientInstance) {
    return browserClientInstance
  }

  browserClientInstance = createSupabaseBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )

  return browserClientInstance
}

export const createBrowserClient = createClient
