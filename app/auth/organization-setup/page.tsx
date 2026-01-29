"use client"

import type React from "react"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { createBrowserClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { Building2 } from "lucide-react"

export default function OrganizationSetupPage() {
  const router = useRouter()
  const [organizationName, setOrganizationName] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setError(null)

    try {
      const supabase = createBrowserClient()

      // Get current user
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser()

      if (userError || !user) {
        setError("Authentication error. Please sign in again.")
        setIsLoading(false)
        setTimeout(() => router.push("/auth/sign-in"), 2000)
        return
      }

      // Create organization
      const { data: newOrg, error: orgError } = await supabase
        .from("organizations")
        .insert([{ name: organizationName }])
        .select("id")
        .single()

      if (orgError) {
        if (orgError.message.includes("duplicate") || orgError.code === "23505") {
          setError("An organization with this name already exists. Please choose a different name.")
        } else {
          setError("Failed to create organization. Please try again.")
        }
        setIsLoading(false)
        return
      }

      // Create user profile linked to organization
      const { error: profileError } = await supabase.from("user_profiles").insert([
        {
          id: user.id,
          organization_id: newOrg.id,
          email: user.email,
          role: "Admin", // Set role to "Admin" for organization creator
        },
      ])

      if (profileError) {
        console.error("[v0] Error creating user profile:", profileError)
        setError("Failed to complete setup. Please contact support.")
        setIsLoading(false)
        return
      }

      router.push("/auth/account-setup")
    } catch (err) {
      console.error("[v0] Organization setup error:", err)
      setError("An unexpected error occurred. Please try again.")
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-[#0a0a0a] p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto w-12 h-12 bg-blue-100 dark:bg-blue-950/20 rounded-full flex items-center justify-center mb-4">
            <Building2 className="w-6 h-6 text-blue-600 dark:text-blue-400" />
          </div>
          <CardTitle>Set Up Your Organization</CardTitle>
          <CardDescription>Create your organization to start managing projects and submittals</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSetup} className="space-y-4">
            {error && (
              <div className="p-3 text-sm text-red-600 bg-red-50 dark:bg-red-950/20 rounded-lg border border-red-200 dark:border-red-900">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="organizationName">Organization Name</Label>
              <Input
                id="organizationName"
                type="text"
                placeholder="Acme Construction"
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                required
                disabled={isLoading}
                minLength={2}
              />
              <p className="text-xs text-gray-500 dark:text-gray-400">This will be the name of your company or team</p>
            </div>

            <Button type="submit" className="w-full" disabled={isLoading || !organizationName.trim()}>
              {isLoading ? (
                <span className="flex items-center gap-2">
                  <LoadingSpinner size="sm" />
                  Creating organization...
                </span>
              ) : (
                "Continue"
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
