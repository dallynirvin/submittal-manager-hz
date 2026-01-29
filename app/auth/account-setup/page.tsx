"use client"

import type React from "react"
import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { createBrowserClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { User } from "lucide-react"

export default function AccountSetupPage() {
  const router = useRouter()
  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")
  const [phoneNumber, setPhoneNumber] = useState("")
  const [jobTitle, setJobTitle] = useState("")
  const [department, setDepartment] = useState("")
  const [timezone, setTimezone] = useState("America/New_York")
  const [isLoading, setIsLoading] = useState(false)
  const [isLoadingProfile, setIsLoadingProfile] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [userId, setUserId] = useState<string | null>(null)

  // Load existing profile data on mount
  useEffect(() => {
    const loadProfile = async () => {
      setIsLoadingProfile(true)
      try {
        const supabase = createBrowserClient()

        // Get current user
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser()

        if (userError || !user) {
          setError("You must be signed in to complete account setup.")
          setTimeout(() => router.push("/auth/sign-in"), 2000)
          return
        }

        setUserId(user.id)

        // Try to load existing profile data
        const { data: profile } = await supabase
          .from("user_profiles")
          .select("first_name, last_name, phone_number, job_title, department, timezone")
          .eq("id", user.id)
          .single()

        if (profile) {
          // Pre-fill form with existing data
          if (profile.first_name) setFirstName(profile.first_name)
          if (profile.last_name) setLastName(profile.last_name)
          if (profile.phone_number) setPhoneNumber(profile.phone_number)
          if (profile.job_title) setJobTitle(profile.job_title)
          if (profile.department) setDepartment(profile.department)
          if (profile.timezone) setTimezone(profile.timezone)
        }
      } catch (err) {
        console.error("[v0] Error loading profile:", err)
      } finally {
        setIsLoadingProfile(false)
      }
    }

    loadProfile()
  }, [router])

  // Format phone number as user types
  const handlePhoneChange = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 10)
    if (digits.length === 0) {
      setPhoneNumber("")
    } else if (digits.length <= 3) {
      setPhoneNumber(`(${digits}`)
    } else if (digits.length <= 6) {
      setPhoneNumber(`(${digits.slice(0, 3)}) ${digits.slice(3)}`)
    } else {
      setPhoneNumber(`(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setError(null)

    // Validate required fields
    if (!firstName.trim()) {
      setError("First name is required.")
      setIsLoading(false)
      return
    }

    if (!lastName.trim()) {
      setError("Last name is required.")
      setIsLoading(false)
      return
    }

    // Validate phone number format if provided
    if (phoneNumber && phoneNumber.replace(/\D/g, "").length !== 10) {
      setError("Please enter a valid 10-digit phone number.")
      setIsLoading(false)
      return
    }

    try {
      const supabase = createBrowserClient()

      if (!userId) {
        setError("Authentication error. Please sign in again.")
        setTimeout(() => router.push("/auth/sign-in"), 2000)
        return
      }

      // Update user profile with account details
      const { error: updateError } = await supabase
        .from("user_profiles")
        .update({
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          phone_number: phoneNumber || null,
          job_title: jobTitle.trim() || null,
          department: department.trim() || null,
          timezone: timezone,
          updated_at: new Date().toISOString(),
        })
        .eq("id", userId)

      if (updateError) {
        console.error("[v0] Error updating profile:", updateError)
        setError("Failed to save account details. Please try again.")
        setIsLoading(false)
        return
      }

      // Success - redirect to dashboard
      window.location.href = "/dashboard"
    } catch (err) {
      console.error("[v0] Account setup error:", err)
      setError("An unexpected error occurred. Please try again.")
      setIsLoading(false)
    }
  }

  if (isLoadingProfile) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-[#0a0a0a]">
        <LoadingSpinner size="lg" />
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-[#0a0a0a] p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto w-12 h-12 bg-blue-100 dark:bg-blue-950/20 rounded-full flex items-center justify-center mb-4">
            <User className="w-6 h-6 text-blue-600 dark:text-blue-400" />
          </div>
          <CardTitle>Complete Your Profile</CardTitle>
          <CardDescription>Step 3 of 3 · Your account details</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 text-sm text-red-600 bg-red-50 dark:bg-red-950/20 rounded-lg border border-red-200 dark:border-red-900">
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="firstName">
                  First Name <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="firstName"
                  type="text"
                  placeholder="John"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                  disabled={isLoading}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="lastName">
                  Last Name <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="lastName"
                  type="text"
                  placeholder="Doe"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  required
                  disabled={isLoading}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="phoneNumber">Phone Number</Label>
              <Input
                id="phoneNumber"
                type="tel"
                placeholder="(555) 123-4567"
                value={phoneNumber}
                onChange={(e) => handlePhoneChange(e.target.value)}
                disabled={isLoading}
              />
              <p className="text-xs text-gray-500 dark:text-gray-400">Optional but recommended for account security</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="jobTitle">Job Title</Label>
              <Input
                id="jobTitle"
                type="text"
                placeholder="Project Manager"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                disabled={isLoading}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="department">Department</Label>
              <Input
                id="department"
                type="text"
                placeholder="Engineering"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                disabled={isLoading}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="timezone">Timezone</Label>
              <Select value={timezone} onValueChange={setTimezone} disabled={isLoading}>
                <SelectTrigger id="timezone">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="America/New_York">Eastern Time (ET)</SelectItem>
                  <SelectItem value="America/Chicago">Central Time (CT)</SelectItem>
                  <SelectItem value="America/Denver">Mountain Time (MT)</SelectItem>
                  <SelectItem value="America/Los_Angeles">Pacific Time (PT)</SelectItem>
                  <SelectItem value="America/Anchorage">Alaska Time (AKT)</SelectItem>
                  <SelectItem value="Pacific/Honolulu">Hawaii Time (HT)</SelectItem>
                  <SelectItem value="UTC">UTC</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Button type="submit" className="w-full" disabled={isLoading || !firstName.trim() || !lastName.trim()}>
              {isLoading ? (
                <span className="flex items-center gap-2">
                  <LoadingSpinner size="sm" />
                  Saving profile...
                </span>
              ) : (
                "Complete Setup"
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
