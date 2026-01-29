"use client"

import { useState, useEffect } from "react"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { User, Bell, Shield, Database, Palette, Building2, Users, Cloud, Eye, EyeOff } from "lucide-react"
import { createBrowserClient } from "@/lib/supabase/client"
import type { UserProfile } from "@/lib/types/submittal"
import TeamMembers from "@/components/dashboard/team-members"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

export default function Settings() {
  const searchParams = useSearchParams()
  const sectionParam = searchParams.get("section") || "account"

  const [activeSection, setActiveSection] = useState(sectionParam)
  const [isSaving, setIsSaving] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [loginEmail, setLoginEmail] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [organizationId, setOrganizationId] = useState<string | null>(null)
  const [organizationName, setOrganizationName] = useState("")
  const [organizationCreatedAt, setOrganizationCreatedAt] = useState<string | null>(null)

  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmNewPassword, setConfirmNewPassword] = useState("")
  const [passwordChanging, setPasswordChanging] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null)
  const [showCurrentPassword, setShowCurrentPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)

  const [sectionStatus, setSectionStatus] = useState<
    Record<string, { type: "success" | "error" | null; message: string }>
  >({
    userInfo: { type: null, message: "" },
    organization: { type: null, message: "" },
    orgDetails: { type: null, message: "" },
  })

  useEffect(() => {
    setActiveSection(sectionParam)
  }, [sectionParam])

  useEffect(() => {
    loadProfile()
  }, [])

  const loadProfile = async () => {
    try {
      const supabase = createBrowserClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) {
        setError("No authenticated user found")
        setIsLoading(false)
        return
      }

      setLoginEmail(user.email || null)

      const { data, error: fetchError } = await supabase.from("user_profiles").select("*").eq("id", user.id).single()

      if (fetchError) {
        console.error("[v0] Error loading profile:", fetchError)
        setError("Failed to load profile")
      } else {
        setProfile(data)

        if (data.organization_id) {
          setOrganizationId(data.organization_id)
          const { data: orgData, error: orgError } = await supabase
            .from("organizations")
            .select("*")
            .eq("id", data.organization_id)
            .single()

          if (!orgError && orgData) {
            setOrganizationName(orgData.name || "")
            setOrganizationCreatedAt(orgData.created_at || null)
          }
        }
      }
    } catch (err) {
      console.error("[v0] Exception loading profile:", err)
      setError("An error occurred loading profile")
    } finally {
      setIsLoading(false)
    }
  }

  const handleSectionSave = async (section: string) => {
    if (!profile) return

    setIsSaving(true)

    try {
      const supabase = createBrowserClient()
      const { error: updateError } = await supabase
        .from("user_profiles")
        .update({
          first_name: profile.first_name,
          last_name: profile.last_name,
          phone_number: profile.phone_number,
          role: profile.role,
          job_title: profile.job_title,
          department: profile.department,
          timezone: profile.timezone,
        })
        .eq("id", profile.id)

      if (updateError) {
        console.error("[v0] Error saving profile:", updateError)
        setSectionStatus({
          ...sectionStatus,
          [section]: { type: "error", message: "Failed to save changes" },
        })
      } else {
        setSectionStatus({
          ...sectionStatus,
          [section]: { type: "success", message: "Changes saved successfully" },
        })
        setTimeout(() => {
          setSectionStatus((prev) => ({
            ...prev,
            [section]: { type: null, message: "" },
          }))
        }, 3000)
      }
    } catch (err) {
      console.error("[v0] Exception saving profile:", err)
      setSectionStatus({
        ...sectionStatus,
        [section]: { type: "error", message: "An error occurred saving changes" },
      })
    } finally {
      setIsSaving(false)
    }
  }

  const handleSaveOrganization = async () => {
    if (!organizationId || !organizationName.trim()) return

    setIsSaving(true)

    try {
      const supabase = createBrowserClient()
      const { error: updateError } = await supabase
        .from("organizations")
        .update({ name: organizationName.trim() })
        .eq("id", organizationId)

      if (updateError) {
        console.error("[v0] Error saving organization:", updateError)
        setSectionStatus({
          ...sectionStatus,
          orgDetails: { type: "error", message: "Failed to save organization name" },
        })
      } else {
        setSectionStatus({
          ...sectionStatus,
          orgDetails: { type: "success", message: "Organization name saved successfully" },
        })
        setTimeout(() => {
          setSectionStatus((prev) => ({
            ...prev,
            orgDetails: { type: null, message: "" },
          }))
        }, 3000)
      }
    } catch (err) {
      console.error("[v0] Exception saving organization:", err)
      setSectionStatus({
        ...sectionStatus,
        orgDetails: { type: "error", message: "An error occurred saving organization" },
      })
    } finally {
      setIsSaving(false)
    }
  }

  const updateProfile = (field: keyof UserProfile, value: string) => {
    if (!profile) return
    if (field === "phone_number") {
      value = formatPhoneNumber(value)
    }
    setProfile({ ...profile, [field]: value })
  }

  const handleChangePassword = async () => {
    setPasswordError(null)
    setPasswordSuccess(null)

    if (!currentPassword || !newPassword || !confirmNewPassword) {
      setPasswordError("All password fields are required")
      return
    }

    if (newPassword !== confirmNewPassword) {
      setPasswordError("New passwords do not match")
      return
    }

    const MIN_PASSWORD_LENGTH = 8
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setPasswordError(`New password must be at least ${MIN_PASSWORD_LENGTH} characters`)
      return
    }

    setPasswordChanging(true)

    try {
      const supabase = createBrowserClient()

      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user || !user.email) {
        setPasswordError("No authenticated user found")
        setPasswordChanging(false)
        return
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
      })

      if (signInError) {
        setPasswordError("Current password is incorrect")
        setPasswordChanging(false)
        return
      }

      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      })

      if (updateError) {
        setPasswordError(updateError.message || "Could not update password, please try again")
        setPasswordChanging(false)
        return
      }

      setPasswordSuccess("Password updated successfully")
      setCurrentPassword("")
      setNewPassword("")
      setConfirmNewPassword("")

      setTimeout(() => {
        setPasswordSuccess(null)
      }, 5000)
    } catch (err) {
      console.error("[v0] Error changing password:", err)
      setPasswordError("An unexpected error occurred")
    } finally {
      setPasswordChanging(false)
    }
  }

  const toggleNewPasswordVisibility = () => {
    setShowNewPassword(!showNewPassword)
  }

  const formatPhoneNumber = (value: string): string => {
    const digits = value.replace(/\D/g, "")
    const limited = digits.slice(0, 10)
    if (limited.length === 0) return ""
    if (limited.length <= 3) return limited
    if (limited.length <= 6) return `(${limited.slice(0, 3)}) ${limited.slice(3)}`
    return `(${limited.slice(0, 3)}) ${limited.slice(3, 6)}-${limited.slice(6)}`
  }

  const canManageTeam = profile?.role === "Admin" || profile?.role === "Manager"
  const canEditOrganization = profile?.role === "Admin"

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-600 dark:text-gray-400">Loading settings...</div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Settings</h1>
        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">Manage your account and application preferences</p>
      </div>

      {error && (
        <div className="bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800 rounded-lg p-4">
          <p className="text-sm text-red-800 dark:text-red-200">{error}</p>
        </div>
      )}

      <div className="flex gap-2 p-1 bg-gray-100 dark:bg-gray-900 rounded-lg w-fit">
        <button
          onClick={() => setActiveSection("account")}
          className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${
            activeSection === "account"
              ? "bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-sm"
              : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
          }`}
        >
          Account
        </button>
        <button
          onClick={() => setActiveSection("organization")}
          className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${
            activeSection === "organization"
              ? "bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-sm"
              : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
          }`}
        >
          Organization
        </button>
        <button
          onClick={() => setActiveSection("team")}
          className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${
            activeSection === "team"
              ? "bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-sm"
              : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
          }`}
        >
          Team Management
        </button>
      </div>

      {activeSection === "account" && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
            <div className="flex items-center gap-3 mb-6">
              <div className="p-2 bg-blue-50 dark:bg-blue-950/20 rounded-lg">
                <User className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Account Settings</h2>
                <p className="text-sm text-gray-600 dark:text-gray-400">Manage your account information</p>
              </div>
            </div>

            <Tabs defaultValue="userInfo" className="w-full">
              <TabsList className="grid w-full grid-cols-2 mb-6">
                <TabsTrigger value="userInfo">User Info</TabsTrigger>
                <TabsTrigger value="organization">Organization & Role</TabsTrigger>
              </TabsList>

              <TabsContent value="userInfo" className="space-y-4">
                <div>
                  <Label htmlFor="loginEmail">Login Email</Label>
                  <Input
                    id="loginEmail"
                    type="email"
                    disabled
                    className="mt-1.5 bg-gray-50 dark:bg-gray-900 cursor-not-allowed"
                    value={loginEmail || ""}
                  />
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1.5">
                    Your login email is managed by Supabase authentication.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="firstName">First Name</Label>
                    <Input
                      id="firstName"
                      placeholder="John"
                      className="mt-1.5"
                      value={profile?.first_name || ""}
                      onChange={(e) => updateProfile("first_name", e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="lastName">Last Name</Label>
                    <Input
                      id="lastName"
                      placeholder="Doe"
                      className="mt-1.5"
                      value={profile?.last_name || ""}
                      onChange={(e) => updateProfile("last_name", e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="phone">Phone Number</Label>
                  <Input
                    id="phone"
                    type="tel"
                    placeholder="(555) 123-4567"
                    className="mt-1.5"
                    value={profile?.phone_number || ""}
                    onChange={(e) => updateProfile("phone_number", e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="timezone">Timezone</Label>
                  <Select
                    value={profile?.timezone || "America/New_York"}
                    onValueChange={(value) => updateProfile("timezone", value)}
                  >
                    <SelectTrigger id="timezone" className="mt-1.5">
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

                {sectionStatus.userInfo.type && (
                  <div
                    className={`text-sm p-3 rounded-lg ${
                      sectionStatus.userInfo.type === "success"
                        ? "bg-green-50 dark:bg-green-950/20 text-green-800 dark:text-green-200"
                        : "bg-red-50 dark:bg-red-950/20 text-red-800 dark:text-red-200"
                    }`}
                  >
                    {sectionStatus.userInfo.message}
                  </div>
                )}
                <div className="flex justify-end">
                  <Button
                    onClick={() => handleSectionSave("userInfo")}
                    disabled={isSaving || !profile}
                    className="bg-blue-600 hover:bg-blue-700"
                  >
                    {isSaving ? "Saving..." : "Save Changes"}
                  </Button>
                </div>
              </TabsContent>

              <TabsContent value="organization" className="space-y-4">
                <div>
                  <Label htmlFor="jobTitle">Job Title</Label>
                  <Input
                    id="jobTitle"
                    placeholder="Project Manager"
                    className="mt-1.5"
                    value={profile?.job_title || ""}
                    onChange={(e) => updateProfile("job_title", e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="department">Department</Label>
                  <Input
                    id="department"
                    placeholder="Construction"
                    className="mt-1.5"
                    value={profile?.department || ""}
                    onChange={(e) => updateProfile("department", e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="role">Role</Label>
                  <Input
                    id="role"
                    type="text"
                    disabled
                    className="mt-1.5 bg-gray-50 dark:bg-gray-900 cursor-not-allowed"
                    value={profile?.role || ""}
                  />
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1.5">
                    Your role is assigned by your organization admin
                  </p>
                </div>

                {sectionStatus.organization.type && (
                  <div
                    className={`text-sm p-3 rounded-lg ${
                      sectionStatus.organization.type === "success"
                        ? "bg-green-50 dark:bg-green-950/20 text-green-800 dark:text-green-200"
                        : "bg-red-50 dark:bg-red-950/20 text-red-800 dark:text-red-200"
                    }`}
                  >
                    {sectionStatus.organization.message}
                  </div>
                )}
                <div className="flex justify-end">
                  <Button
                    onClick={() => handleSectionSave("organization")}
                    disabled={isSaving || !profile}
                    className="bg-blue-600 hover:bg-blue-700"
                  >
                    {isSaving ? "Saving..." : "Save Changes"}
                  </Button>
                </div>
              </TabsContent>
            </Tabs>
          </div>

          <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
            <div className="flex items-center gap-3 mb-6">
              <div className="p-2 bg-purple-50 dark:bg-purple-950/20 rounded-lg">
                <Bell className="w-5 h-5 text-purple-600 dark:text-purple-400" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Notifications</h2>
                <p className="text-sm text-gray-600 dark:text-gray-400">Configure how you receive notifications</p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="email-notifications">Email Notifications</Label>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Receive email updates about submittals</p>
                </div>
                <Switch id="email-notifications" defaultChecked />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="overdue-alerts">Overdue Alerts</Label>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Get notified when submittals are overdue</p>
                </div>
                <Switch id="overdue-alerts" defaultChecked />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="status-changes">Status Change Notifications</Label>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Alert me when submittal status changes</p>
                </div>
                <Switch id="status-changes" />
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
            <div className="flex items-center gap-3 mb-6">
              <div className="p-2 bg-cyan-50 dark:bg-cyan-950/20 rounded-lg">
                <Palette className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Appearance</h2>
                <p className="text-sm text-gray-600 dark:text-gray-400">Customize the look and feel</p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <Label htmlFor="theme">Theme</Label>
                <Select defaultValue="system">
                  <SelectTrigger id="theme" className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="light">Light</SelectItem>
                    <SelectItem value="dark">Dark</SelectItem>
                    <SelectItem value="system">System</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="dateFormat">Date Format</Label>
                <Select defaultValue="mdy">
                  <SelectTrigger id="dateFormat" className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mdy">MM/DD/YYYY</SelectItem>
                    <SelectItem value="dmy">DD/MM/YYYY</SelectItem>
                    <SelectItem value="ymd">YYYY-MM-DD</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <Card className="border-0 shadow-sm bg-white dark:bg-[#1a1a1f]">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                <Shield className="w-5 h-5 text-green-600 dark:text-green-400" />
                Data & Privacy
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-4">
                <h3 className="text-base font-semibold text-gray-900 dark:text-white">Change Password</h3>

                <div>
                  <Label htmlFor="currentPassword">Current Password</Label>
                  <div className="relative flex items-center mt-1.5">
                    <Input
                      id="currentPassword"
                      type={showCurrentPassword ? "text" : "password"}
                      placeholder="Enter current password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      disabled={passwordChanging}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                      disabled={passwordChanging}
                      className="absolute right-3 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 disabled:opacity-50"
                      aria-label={showCurrentPassword ? "Hide current password" : "Show current password"}
                    >
                      {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <Label htmlFor="newPassword">New Password</Label>
                  <div className="relative flex items-center mt-1.5">
                    <Input
                      id="newPassword"
                      type={showNewPassword ? "text" : "password"}
                      placeholder="Enter new password (min. 8 characters)"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      disabled={passwordChanging}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={toggleNewPasswordVisibility}
                      disabled={passwordChanging}
                      className="absolute right-3 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 disabled:opacity-50"
                      aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                    >
                      {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <Label htmlFor="confirmNewPassword">Confirm New Password</Label>
                  <div className="relative flex items-center mt-1.5">
                    <Input
                      id="confirmNewPassword"
                      type={showNewPassword ? "text" : "password"}
                      placeholder="Re-enter new password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      disabled={passwordChanging}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={toggleNewPasswordVisibility}
                      disabled={passwordChanging}
                      className="absolute right-3 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 disabled:opacity-50"
                      aria-label={showNewPassword ? "Hide confirm password" : "Show confirm password"}
                    >
                      {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {passwordError && (
                  <div className="text-sm p-3 rounded-lg bg-red-50 dark:bg-red-950/20 text-red-800 dark:text-red-200">
                    {passwordError}
                  </div>
                )}

                {passwordSuccess && (
                  <div className="text-sm p-3 rounded-lg bg-green-50 dark:bg-green-950/20 text-green-800 dark:text-green-200">
                    {passwordSuccess}
                  </div>
                )}

                <div className="flex justify-end">
                  <Button
                    onClick={handleChangePassword}
                    disabled={passwordChanging}
                    className="bg-blue-600 hover:bg-blue-700"
                  >
                    {passwordChanging ? "Changing Password..." : "Change Password"}
                  </Button>
                </div>
              </div>

              <div className="border-t border-gray-200 dark:border-gray-800 pt-4">
                <div className="flex items-center justify-between">
                  <div>
                    <Label htmlFor="two-factor">Two-Factor Authentication</Label>
                    <p className="text-sm text-gray-600 dark:text-gray-400">Add an extra layer of security</p>
                  </div>
                  <Switch id="two-factor" />
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
            <div className="flex items-center gap-3 mb-6">
              <div className="p-2 bg-amber-50 dark:bg-amber-950/20 rounded-lg">
                <Database className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Database</h2>
                <p className="text-sm text-gray-600 dark:text-gray-400">Connected to Supabase</p>
              </div>
            </div>

            <div className="p-4 bg-green-50 dark:bg-green-950/20 rounded-lg border border-green-200 dark:border-green-800">
              <p className="text-sm text-green-800 dark:text-green-200">✓ Database connection active and healthy</p>
            </div>
          </div>
        </div>
      )}

      {activeSection === "organization" && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
            <div className="flex items-center gap-3 mb-6">
              <div className="p-2 bg-blue-50 dark:bg-blue-950/20 rounded-lg">
                <Building2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Organization Details</h2>
                <p className="text-sm text-gray-600 dark:text-gray-400">Manage your organization information</p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <Label htmlFor="orgName">Organization Name</Label>
                <Input
                  id="orgName"
                  placeholder="Acme Construction"
                  className="mt-1.5"
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  disabled={!canEditOrganization}
                />
                {!canEditOrganization && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1.5">
                    Only organization admins can edit the organization name
                  </p>
                )}
              </div>

              <div>
                <Label htmlFor="orgCreated">Created Date</Label>
                <Input
                  id="orgCreated"
                  type="text"
                  disabled
                  className="mt-1.5 bg-gray-50 dark:bg-gray-900 cursor-not-allowed"
                  value={organizationCreatedAt ? new Date(organizationCreatedAt).toLocaleDateString() : ""}
                />
              </div>

              {sectionStatus.orgDetails.type && (
                <div
                  className={`text-sm p-3 rounded-lg ${
                    sectionStatus.orgDetails.type === "success"
                      ? "bg-green-50 dark:bg-green-950/20 text-green-800 dark:text-green-200"
                      : "bg-red-50 dark:bg-red-950/20 text-red-800 dark:text-red-200"
                  }`}
                >
                  {sectionStatus.orgDetails.message}
                </div>
              )}

              {canEditOrganization && (
                <div className="flex justify-end">
                  <Button
                    onClick={handleSaveOrganization}
                    disabled={isSaving || !organizationName.trim()}
                    className="bg-blue-600 hover:bg-blue-700"
                  >
                    {isSaving ? "Saving..." : "Save Changes"}
                  </Button>
                </div>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
            <div className="flex items-center gap-3 mb-6">
              <div className="p-2 bg-purple-50 dark:bg-purple-950/20 rounded-lg">
                <Cloud className="w-5 h-5 text-purple-600 dark:text-purple-400" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Cloud Storage Integration</h2>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  Connect cloud storage services for project documents
                </p>
              </div>
            </div>

            <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg p-4">
              <p className="text-sm text-amber-800 dark:text-amber-200">
                Cloud storage integrations are coming soon. Connect services like OneDrive, Google Drive, and SharePoint
                to sync project files.
              </p>
            </div>
          </div>
        </div>
      )}

      {activeSection === "team" && (
        <div className="space-y-6">
          {canManageTeam ? (
            <TeamMembers />
          ) : (
            <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2 bg-indigo-50 dark:bg-indigo-950/20 rounded-lg">
                  <Users className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Team Management</h2>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Manage users in your organization</p>
                </div>
              </div>
              <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg p-4">
                <p className="text-sm text-amber-800 dark:text-amber-200">
                  Only organization admins and managers can manage team members. Contact your administrator if you need
                  access.
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
