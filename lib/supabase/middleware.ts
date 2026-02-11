import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"

export async function updateSession(request: NextRequest) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return NextResponse.next({ request })
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        supabaseResponse = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options))
      },
    },
  })

  // Get authenticated user (if any)
  let user = null
  try {
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser()
    user = authUser
  } catch (error) {
    console.error("[v0] Middleware: Auth error:", error)
    // Continue without user - will handle in route
  }

  // Route classification
  const isAuthPage = request.nextUrl.pathname.startsWith("/auth/")
  const isOrganizationSetup = request.nextUrl.pathname === "/auth/organization-setup"
  const protectedPaths = ["/dashboard", "/organization", "/projects", "/settings"]
  const isProtectedPath = protectedPaths.some((path) => request.nextUrl.pathname.startsWith(path))

  // Handle auth pages when user is logged in
  if (isAuthPage && user && !isOrganizationSetup) {
    try {
      const { data: profile } = await supabase.from("user_profiles").select("organization_id").eq("id", user.id).single()

      if (!profile?.organization_id) {
        // User needs to complete organization setup
        const url = request.nextUrl.clone()
        url.pathname = "/auth/organization-setup"
        return NextResponse.redirect(url)
      } else {
        // User has completed setup, redirect to dashboard
        const url = request.nextUrl.clone()
        url.pathname = "/dashboard"
        return NextResponse.redirect(url)
      }
    } catch (error) {
      console.error("[v0] Middleware: Profile lookup error:", error)
      // Continue with response if profile lookup fails
      return supabaseResponse
    }
  }

  // Allow access to auth pages for unauthenticated users
  if (isAuthPage) {
    return supabaseResponse
  }

  // Handle protected routes
  if (isProtectedPath) {
    if (!user) {
      // Not authenticated - redirect to sign-in
      const url = request.nextUrl.clone()
      url.pathname = "/auth/sign-in"
      return NextResponse.redirect(url)
    }

    // User is authenticated - check organization setup
    try {
      const { data: profile } = await supabase.from("user_profiles").select("organization_id").eq("id", user.id).single()

      if (!profile?.organization_id) {
        // User hasn't completed organization setup
        const url = request.nextUrl.clone()
        url.pathname = "/auth/organization-setup"
        return NextResponse.redirect(url)
      }
    } catch (error) {
      console.error("[v0] Middleware: Protected route profile check failed:", error)
      // Allow request through - profile data will be fetched client-side with retries
    }
  }

  return supabaseResponse
}
