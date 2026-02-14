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
  let hasOrgId = false

  try {
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser()
    user = authUser

    // Fetch profile only once if user exists
    if (user) {
      const { data: profile } = await supabase
        .from("user_profiles")
        .select("organization_id")
        .eq("id", user.id)
        .single()
      hasOrgId = !!profile?.organization_id
    }
  } catch (error) {
    // Fail open on error - let client-side handle auth
    return supabaseResponse
  }

  // Route classification
  const isAuthPage = request.nextUrl.pathname.startsWith("/auth/")
  const isOrganizationSetup = request.nextUrl.pathname === "/auth/organization-setup"
  const protectedPaths = ["/dashboard", "/organization", "/projects", "/settings"]
  const isProtectedPath = protectedPaths.some((path) => request.nextUrl.pathname.startsWith(path))

  // Handle auth pages when user is logged in
  if (isAuthPage && user && !isOrganizationSetup) {
    if (!hasOrgId) {
      const url = request.nextUrl.clone()
      url.pathname = "/auth/organization-setup"
      return NextResponse.redirect(url)
    } else {
      const url = request.nextUrl.clone()
      url.pathname = "/dashboard"
      return NextResponse.redirect(url)
    }
  }

  // Allow access to auth pages for unauthenticated users
  if (isAuthPage) {
    return supabaseResponse
  }

  // Handle protected routes
  if (isProtectedPath) {
    if (!user) {
      const url = request.nextUrl.clone()
      url.pathname = "/auth/sign-in"
      return NextResponse.redirect(url)
    }

    if (!hasOrgId) {
      const url = request.nextUrl.clone()
      url.pathname = "/auth/organization-setup"
      return NextResponse.redirect(url)
    }
  }

  return supabaseResponse
}
