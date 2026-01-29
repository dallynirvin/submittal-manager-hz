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
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Route classification
  const isAuthPage = request.nextUrl.pathname.startsWith("/auth/")
  const isOrganizationSetup = request.nextUrl.pathname === "/auth/organization-setup"
  const protectedPaths = ["/dashboard", "/organization", "/projects", "/settings"]
  const isProtectedPath = protectedPaths.some((path) => request.nextUrl.pathname.startsWith(path))

  // Handle auth pages when user is logged in
  if (isAuthPage && user && !isOrganizationSetup) {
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
    const { data: profile } = await supabase.from("user_profiles").select("organization_id").eq("id", user.id).single()

    if (!profile?.organization_id) {
      // User hasn't completed organization setup
      const url = request.nextUrl.clone()
      url.pathname = "/auth/organization-setup"
      return NextResponse.redirect(url)
    }
  }

  return supabaseResponse
}
