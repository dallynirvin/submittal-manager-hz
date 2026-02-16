"use client"

import { useEffect, useState } from "react"
import { Building2, Cloud, Microscope as Microsoft, Plus } from "lucide-react"
import Layout from "@/components/dashboard/layout"
import { createBrowserClient } from "@/lib/supabase/client"
import type { Organization } from "@/lib/types/submittal"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { ErrorMessage } from "@/components/ui/error-message"
import { Button } from "@/components/ui/button"
import TeamMembers from "@/components/dashboard/team-members"

export default function OrganizationPage() {
  const [organization, setOrganization] = useState<Organization | null>(null)
  const [projectCount, setProjectCount] = useState(0)
  const [submittalCount, setSubmittalCount] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchOrganizationData()
  }, [])

  async function fetchOrganizationData() {
    setIsLoading(true)
    setError(null)

    try {
      const supabase = createBrowserClient()

      // Get current user's organization
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) {
        throw new Error("User not authenticated")
      }

      // Get user profile to find organization
      const { data: profile, error: profileError } = await supabase
        .from("user_profiles")
        .select("organization_id")
        .eq("id", user.id)
        .single()

      if (profileError) throw profileError

      // Get organization details
      const { data: org, error: orgError } = await supabase
        .from("organizations")
        .select("*")
        .eq("id", profile.organization_id)
        .single()

      if (orgError) throw orgError

      setOrganization(org)

      // Get project count for this organization
      const { data: projects, error: projectsError } = await supabase
        .from("projects")
        .select("id")
        .eq("organization_id", profile.organization_id)

      if (projectsError) throw projectsError

      setProjectCount(projects?.length || 0)

      const { data: submittals, error: submittalsError } = await supabase
        .from("submittals")
        .select("id")
        .eq("organization_id", profile.organization_id)

      if (submittalsError) throw submittalsError

      setSubmittalCount(submittals?.length || 0)
    } catch (err) {
      console.error("[v0] Error fetching organization:", err)
      const errorMessage = err instanceof Error ? err.message : "Failed to load organization"
      setError(errorMessage)
    } finally {
      setIsLoading(false)
    }
  }

  if (isLoading) {
    return (
      <Layout>
        <div className="flex items-center justify-center py-12">
          <LoadingSpinner size="lg" text="Loading organization..." />
        </div>
      </Layout>
    )
  }

  if (error) {
    return (
      <Layout>
        <ErrorMessage title="Failed to Load Organization" message={error} onRetry={fetchOrganizationData} />
      </Layout>
    )
  }

  if (!organization) {
    return (
      <Layout>
        <div className="text-center py-12 text-gray-600 dark:text-gray-400">Organization not found</div>
      </Layout>
    )
  }

  return (
    <Layout>
      <div className="space-y-6">
        {/* Page Header */}
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Organization</h1>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">Manage your organization details and settings</p>
        </div>

        {/* Organization Details Card */}
        <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
          <div className="flex items-start gap-4 mb-6">
            <div className="p-3 bg-blue-50 dark:bg-blue-950/20 rounded-lg">
              <Building2 className="w-8 h-8 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">{organization.name}</h2>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                {organization.created_at
                  ? `Created ${new Date(organization.created_at).toLocaleDateString()}`
                  : "Organization"}
              </p>
            </div>
          </div>

          {/* Organization Stats */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white uppercase tracking-wider">
              Organization Stats
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-900/50 rounded-lg">
                <span className="text-sm text-gray-600 dark:text-gray-400">Active Projects</span>
                <span className="text-2xl font-bold text-gray-900 dark:text-white">{projectCount}</span>
              </div>
              <div className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-900/50 rounded-lg">
                <span className="text-sm text-gray-600 dark:text-gray-400">Total Submittals</span>
                <span className="text-2xl font-bold text-gray-900 dark:text-white">{submittalCount}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Team Members */}
        <TeamMembers organizationId={organization.id} />

        {/* Cloud Storage Integration */}
        <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-3 bg-purple-50 dark:bg-purple-950/20 rounded-lg">
              <Cloud className="w-6 h-6 text-purple-600 dark:text-purple-400" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">Cloud Storage Integration</h3>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Connect cloud storage services for project documents
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* OneDrive Integration */}
            <div className="border border-gray-200 dark:border-gray-800 rounded-lg p-4 hover:border-gray-300 dark:hover:border-gray-700 transition-colors">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-50 dark:bg-blue-950/20 rounded">
                    <Microsoft className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-gray-900 dark:text-white">OneDrive</h4>
                    <p className="text-xs text-gray-500 dark:text-gray-500">Microsoft</p>
                  </div>
                </div>
              </div>
              <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                Store project files and submittals in OneDrive for easy access and collaboration.
              </p>
              <Button variant="outline" className="w-full text-sm gap-2 bg-transparent">
                <Plus className="w-4 h-4" />
                Connect
              </Button>
            </div>

            {/* Google Drive Integration */}
            <div className="border border-gray-200 dark:border-gray-800 rounded-lg p-4 hover:border-gray-300 dark:hover:border-gray-700 transition-colors">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-red-50 dark:bg-red-950/20 rounded">
                    <Cloud className="w-5 h-5 text-red-600 dark:text-red-400" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-gray-900 dark:text-white">Google Drive</h4>
                    <p className="text-xs text-gray-500 dark:text-gray-500">Google</p>
                  </div>
                </div>
              </div>
              <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                Sync project documents with Google Drive for integrated workflow management.
              </p>
              <Button variant="outline" className="w-full text-sm gap-2 bg-transparent">
                <Plus className="w-4 h-4" />
                Connect
              </Button>
            </div>

            {/* SharePoint Integration */}
            <div className="border border-gray-200 dark:border-gray-800 rounded-lg p-4 hover:border-gray-300 dark:hover:border-gray-700 transition-colors">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-green-50 dark:bg-green-950/20 rounded">
                    <Cloud className="w-5 h-5 text-green-600 dark:text-green-400" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-gray-900 dark:text-white">SharePoint</h4>
                    <p className="text-xs text-gray-500 dark:text-gray-500">Microsoft</p>
                  </div>
                </div>
              </div>
              <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                Enterprise document management and collaboration with SharePoint.
              </p>
              <Button variant="outline" className="w-full text-sm gap-2 bg-transparent">
                <Plus className="w-4 h-4" />
                Connect
              </Button>
            </div>
          </div>

          {/* Connected Services Info */}
          <div className="mt-6 pt-6 border-t border-gray-200 dark:border-gray-800">
            <p className="text-sm text-gray-600 dark:text-gray-400">
              <span className="font-semibold">Connected Services:</span> None configured yet. Connect a cloud storage
              service to enable project file synchronization.
            </p>
          </div>
        </div>
      </div>
    </Layout>
  )
}
