import { createBrowserClient as createSupabaseBrowserClient } from "@supabase/ssr"
import type { SupabaseClient } from "@supabase/supabase-js"

// Singleton instance to prevent multiple GoTrueClient instances
let browserClientInstance: SupabaseClient | null = null
let clientCreationCount = 0

export function createClient() {
  if (browserClientInstance) {
    return browserClientInstance
  }

  clientCreationCount++
  
  if (process.env.NODE_ENV === "development") {
    console.log(`[v0] Creating Supabase browser client (count: ${clientCreationCount})`)
    if (clientCreationCount > 1) {
      console.warn("[v0] WARNING: Multiple browser client instances created! This should only happen once.")
    }
  }

  browserClientInstance = createSupabaseBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )

  return browserClientInstance
}

export const createBrowserClient = createClient
