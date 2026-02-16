"use client"
import { FileText } from "lucide-react"
import { StatCard } from "@/components/ui/stat-card"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { createBrowserClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  ArrowLeft,
  RefreshCw,
  Plus,
  ChevronRight,
  CalendarIcon,
  TrendingUp,
  BarChart3,
  SettingsIcon,
  Trash2,
} from "lucide-react"
import { DatePicker } from "@/components/ui/date-picker"
import Layout from "@/components/dashboard/layout"
import type { Project, Submittal } from "@/lib/types/submittal"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { ErrorMessage } from "@/components/ui/error-message"
import SubmittalStatusBadge from "@/components/ui/submittal-status-badge"
import { SubmittalDialog } from "./submittal-dialog"
import { calculateDueDate, calculateDaysUntilDue, formatDate } from "@/lib/utils/date-helpers"

interface ProjectDetailProps {
  projectId: string
}

export default function ProjectDetail({ projectId }: ProjectDetailProps) {
  const router = useRouter()
  const [project, setProject] = useState<Project | null>(null)
  const [submittals, setSubmittals] = useState<Submittal[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSummaryLoading, setIsSummaryLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState("submittals")
  const [isEditingSettings, setIsEditingSettings] = useState(false)
  const [isSavingSettings, setIsSavingSettings] = useState(false)
  const [projectSettings, setProjectSettings] = useState({
    name: "",
    location: "",
    client_name: "",
    client_reference: "",
    start_date: "",
    end_date: "",
    timezone: "",
  })
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [deleteConfirmationText, setDeleteConfirmationText] = useState("")
  const [isDeleting, setIsDeleting] = useState(false)
  const [isDialogOpen, setIsDialogOpen] = useState(false) // Declare isDialogOpen variable
  const supabase = createBrowserClient()

  useEffect(() => {
    // Check for invalid projectId first
    if (!projectId || projectId.trim() === "") {
      setError("Invalid project ID. Please return to the projects list and select a project again.")
      setIsLoading(false)
      return
    }

    // Check authentication before fetching project
    const checkAuthAndFetch = async () => {
      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
          setError("You must be signed in to view this project.")
          setIsLoading(false)
          return
        }

        // Auth is valid, proceed with fetching project data
        await fetchProjectData()
      } catch (err) {
        console.error("Error checking authentication:", err)
        setError("An unexpected error occurred. Please try again.")
        setIsLoading(false)
      }
    }

    checkAuthAndFetch()
  }, [projectId])

  async function fetchProjectData() {
    setIsLoading(true)
    setError(null)

    try {
      const { data: projectData, error: projectError } = await supabase
        .from("projects")
        .select("*")
        .eq("id", projectId)
        .single()

      if (projectError || !projectData) {
        setError("We couldn't find this project. It may have been deleted or you may not have access.")
        setProject(null)
        return
      }

      setProject(projectData)

      setProjectSettings({
        name: projectData.name || "",
        location: projectData.location || "",
        client_name: projectData.client_name || "",
        client_reference: projectData.client_reference || "",
        start_date: projectData.start_date || "",
        end_date: projectData.end_date || "",
        timezone: projectData.timezone || "",
      })

      const { data: submittalsData, error: submittalsError } = await supabase
        .from("submittals")
        .select("*")
        .eq("project", projectData.name)
        .order("due_date", { ascending: true })

      if (submittalsError) throw submittalsError
      setSubmittals(submittalsData || [])
    } catch (err) {
      console.error("Error fetching project data:", err)
      setError(err instanceof Error ? err.message : "Failed to load project")
    } finally {
      setIsLoading(false)
    }
  }

  async function loadSubmittals() {
    if (!project) return

    setIsSummaryLoading(true)
    setError(null)

    try {
      const { data: submittalsData, error: submittalsError } = await supabase
        .from("submittals")
        .select("*")
        .eq("project", project.name)
        .order("due_date", { ascending: true })

      if (submittalsError) throw submittalsError
      setSubmittals(submittalsData || [])
    } catch (err) {
      console.error("Error fetching submittals:", err)
      setError(err instanceof Error ? err.message : "Failed to refresh submittals")
    } finally {
      setIsSummaryLoading(false)
    }
  }

  async function handleSaveSettings() {
    if (!project) return

    if (projectSettings.start_date && projectSettings.end_date) {
      const startDate = new Date(projectSettings.start_date)
      const endDate = new Date(projectSettings.end_date)
      if (startDate > endDate) {
        setError("End date must be after start date")
        return
      }
    }

    setIsSavingSettings(true)
    setError(null)

    try {
      const { error: updateError } = await supabase
        .from("projects")
        .update({
          name: projectSettings.name,
          location: projectSettings.location || null,
          client_name: projectSettings.client_name || null,
          client_reference: projectSettings.client_reference || null,
          start_date: projectSettings.start_date || null,
          end_date: projectSettings.end_date || null,
          timezone: projectSettings.timezone || null,
        })
        .eq("id", projectId)

      if (updateError) throw updateError

      setIsEditingSettings(false)
      await fetchProjectData()
    } catch (err) {
      console.error("Error saving project settings:", err)
      setError(err instanceof Error ? err.message : "Failed to save settings")
    } finally {
      setIsSavingSettings(false)
    }
  }

  async function handleDeleteProject() {
    if (!project || deleteConfirmationText !== project.name) {
      return
    }

    setIsDeleting(true)
    setError(null)

    try {
      const { error: deleteError } = await supabase.from("projects").delete().eq("id", projectId)

      if (deleteError) throw deleteError

      router.push("/projects")
    } catch (err) {
      console.error("Error deleting project:", err)
      setError(err instanceof Error ? err.message : "Failed to delete project")
      setIsDeleting(false)
    }
  }

  if (isLoading) {
    return (
      <Layout>
        <div className="flex items-center justify-center py-12">
          <LoadingSpinner size="lg" text="Loading project..." />
        </div>
      </Layout>
    )
  }

  if (error) {
    return (
      <Layout>
        <ErrorMessage title="Failed to Load Project" message={error} onRetry={fetchProjectData} />
      </Layout>
    )
  }

  if (!project) {
    return (
      <Layout>
        <ErrorMessage
          title="Project Not Found"
          message="The project could not be loaded. Please return to the projects list and try again."
          onRetry={() => router.push("/projects")}
        />
      </Layout>
    )
  }

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="sm" onClick={() => router.push("/projects")} className="h-9 px-2">
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{project.name}</h1>
              <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">Manage project details and submittals</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setIsDeleteDialogOpen(true)} className="h-9">
              <Trash2 className="w-4 h-4 mr-2" />
              Delete Project
            </Button>
          </div>
        </div>

        {/* Replace the summary cards grid section to use StatCard component with isLoading prop */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <StatCard label="Total Submittals" value={submittals.length} isLoading={isSummaryLoading} />
          <StatCard
            label="Active"
            value={submittals.filter((s) => s.status === "Active").length}
            isLoading={isSummaryLoading}
          />
          <StatCard
            label="Approved"
            value={submittals.filter((s) => s.status === "Approved").length}
            isLoading={isSummaryLoading}
          />
          <StatCard
            label="Overdue"
            value={
              submittals.filter((s) => {
                const dueDate = new Date(s.due_date)
                return dueDate < new Date() && s.status !== "Approved"
              }).length
            }
            isLoading={isSummaryLoading}
          />
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <TabsList className="grid w-full grid-cols-5 lg:w-auto lg:inline-grid">
              <TabsTrigger value="submittals" className="gap-2">
                <FileText className="w-4 h-4" />
                Submittals
              </TabsTrigger>
              <TabsTrigger value="calendar" className="gap-2">
                <CalendarIcon className="w-4 h-4" />
                Calendar
              </TabsTrigger>
              <TabsTrigger value="gantt" className="gap-2">
                <TrendingUp className="w-4 h-4" />
                Gantt Chart
              </TabsTrigger>
              <TabsTrigger value="analytics" className="gap-2">
                <BarChart3 className="w-4 h-4" />
                Analytics
              </TabsTrigger>
              <TabsTrigger value="settings" className="gap-2">
                <SettingsIcon className="w-4 h-4" />
                Settings
              </TabsTrigger>
            </TabsList>
            {activeTab === "submittals" && (
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={loadSubmittals}
                  disabled={isSummaryLoading}
                  className="h-9 gap-2 bg-transparent"
                >
                  <RefreshCw className={`w-4 h-4 ${isSummaryLoading ? "animate-spin" : ""}`} />
                  Refresh
                </Button>
                <Button onClick={() => setIsDialogOpen(true)} className="bg-blue-600 hover:bg-blue-700 h-9 gap-2">
                  <Plus className="w-4 h-4" />
                  New Submittal
                </Button>
              </div>
            )}
          </div>

          <TabsContent value="submittals" className="space-y-4">
            <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 dark:bg-gray-800/50 border-b border-gray-200 dark:border-gray-800">
                    <tr>
                      <th className="px-5 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">Due Date</th>
                      <th className="px-5 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">Title</th>
                      <th className="px-5 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">Status</th>
                      <th className="px-5 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">
                        Days until due
                      </th>
                      <th className="px-5 py-3 text-center font-semibold text-gray-700 dark:text-gray-300">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {submittals.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-5 py-8 text-center text-gray-500 dark:text-gray-400">
                          No submittals found. Create your first submittal to get started.
                        </td>
                      </tr>
                    ) : (
                      submittals.map((item) => {
                        const dueDate = calculateDueDate(item.anchor_date, item.lead_time)
                        const daysUntil = calculateDaysUntilDue(dueDate)

                        return (
                          <tr
                            key={item.id}
                            className="border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors"
                          >
                            <td className="px-5 py-3 text-gray-900 dark:text-gray-100 font-medium">
                              {formatDate(dueDate)}
                            </td>
                            <td className="px-5 py-3 text-gray-900 dark:text-gray-100">{item.title}</td>
                            <td className="px-5 py-3">
                              <SubmittalStatusBadge status={item.status} />
                            </td>
                            <td
                              className={`px-5 py-3 ${daysUntil < 0 ? "text-red-600 dark:text-red-400 font-semibold" : "text-gray-600 dark:text-gray-400"}`}
                            >
                              {daysUntil === 0
                                ? "Due today"
                                : daysUntil > 0
                                  ? `${daysUntil} days`
                                  : `${Math.abs(daysUntil)} days overdue`}
                            </td>
                            <td className="px-5 py-3 text-center">
                              {/* Placeholder for Link component */}
                              <span className="text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300">
                                <ChevronRight className="w-4 h-4 inline" />
                              </span>
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="calendar" className="space-y-4">
            <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Calendar View</h3>
              <div className="text-center py-12 text-gray-600 dark:text-gray-400">
                <CalendarIcon className="w-12 h-12 mx-auto mb-4 opacity-50" />
                <p>Calendar view coming soon</p>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="gantt" className="space-y-4">
            <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Gantt Chart</h3>
              <div className="text-center py-12 text-gray-600 dark:text-gray-400">
                <TrendingUp className="w-12 h-12 mx-auto mb-4 opacity-50" />
                <p>Gantt chart view coming soon</p>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="analytics" className="space-y-4">
            <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Project Analytics</h3>
              <div className="text-center py-12 text-gray-600 dark:text-gray-400">
                <BarChart3 className="w-12 h-12 mx-auto mb-4 opacity-50" />
                <p>Analytics view coming soon</p>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="settings" className="space-y-4">
            <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Project Settings</h3>
                {!isEditingSettings ? (
                  <Button onClick={() => setIsEditingSettings(true)} variant="outline" size="sm">
                    Edit Settings
                  </Button>
                ) : (
                  <div className="flex gap-2">
                    <Button
                      onClick={() => {
                        setIsEditingSettings(false)
                        setProjectSettings({
                          name: project?.name || "",
                          location: project?.location || "",
                          client_name: project?.client_name || "",
                          client_reference: project?.client_reference || "",
                          start_date: project?.start_date || "",
                          end_date: project?.end_date || "",
                          timezone: project?.timezone || "",
                        })
                      }}
                      variant="outline"
                      size="sm"
                      disabled={isSavingSettings}
                    >
                      Cancel
                    </Button>
                    <Button onClick={handleSaveSettings} size="sm" disabled={isSavingSettings}>
                      {isSavingSettings ? "Saving..." : "Save Changes"}
                    </Button>
                  </div>
                )}
              </div>

              <div className="space-y-6 max-w-2xl">
                <div className="space-y-4">
                  <h4 className="text-sm font-semibold text-gray-900 dark:text-white">Basic Information</h4>
                  <div className="space-y-2">
                    <Label htmlFor="project-name">Project Name</Label>
                    <Input
                      id="project-name"
                      value={projectSettings.name}
                      onChange={(e) => setProjectSettings({ ...projectSettings, name: e.target.value })}
                      readOnly={!isEditingSettings}
                      className={!isEditingSettings ? "bg-gray-50 dark:bg-gray-900" : ""}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="location">Location</Label>
                    <Input
                      id="location"
                      value={projectSettings.location}
                      onChange={(e) => setProjectSettings({ ...projectSettings, location: e.target.value })}
                      placeholder="e.g., Houston, TX"
                      readOnly={!isEditingSettings}
                      className={!isEditingSettings ? "bg-gray-50 dark:bg-gray-900" : ""}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="project-status">Project Status</Label>
                    <Select value={project?.status} disabled>
                      <SelectTrigger className="bg-gray-50 dark:bg-gray-900">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Active">Active</SelectItem>
                        <SelectItem value="On Hold">On Hold</SelectItem>
                        <SelectItem value="Completed">Completed</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-4">
                  <h4 className="text-sm font-semibold text-gray-900 dark:text-white">Timeline & Location</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="start-date">Start Date</Label>
                      <DatePicker
                        value={projectSettings.start_date}
                        onChange={(date) => setProjectSettings({ ...projectSettings, start_date: date })}
                        placeholder="Select start date"
                        disabled={!isEditingSettings}
                        className={!isEditingSettings ? "bg-gray-50 dark:bg-gray-900" : ""}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="end-date">End Date</Label>
                      <DatePicker
                        value={projectSettings.end_date}
                        onChange={(date) => setProjectSettings({ ...projectSettings, end_date: date })}
                        placeholder="Select end date"
                        disabled={!isEditingSettings}
                        className={!isEditingSettings ? "bg-gray-50 dark:bg-gray-900" : ""}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="timezone">Timezone</Label>
                    <Select
                      value={projectSettings.timezone}
                      onValueChange={(value) => setProjectSettings({ ...projectSettings, timezone: value })}
                      disabled={!isEditingSettings}
                    >
                      <SelectTrigger id="timezone">
                        <SelectValue placeholder="Select timezone" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="America/New_York">Eastern Time</SelectItem>
                        <SelectItem value="America/Chicago">Central Time</SelectItem>
                        <SelectItem value="America/Denver">Mountain Time</SelectItem>
                        <SelectItem value="America/Los_Angeles">Pacific Time</SelectItem>
                        <SelectItem value="America/Phoenix">Arizona Time</SelectItem>
                        <SelectItem value="America/Anchorage">Alaska Time</SelectItem>
                        <SelectItem value="Pacific/Honolulu">Hawaii Time</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {project && (
                  <div className="pt-4 border-t border-gray-200 dark:border-gray-800">
                    <h4 className="text-sm font-semibold text-gray-900 dark:text-white mb-3">Project Info</h4>
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-gray-600 dark:text-gray-400">Created:</span>
                        <span className="text-gray-900 dark:text-white">
                          {project.created_at ? new Date(project.created_at).toLocaleDateString() : "N/A"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-600 dark:text-gray-400">Last Updated:</span>
                        <span className="text-gray-900 dark:text-white">
                          {project.updated_at ? new Date(project.updated_at).toLocaleDateString() : "N/A"}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="pt-6 border-t border-gray-200 dark:border-gray-800">
                  <div className="bg-red-50 dark:bg-red-950/20 border-2 border-red-200 dark:border-red-900 rounded-lg p-6">
                    <div className="flex items-start gap-3 mb-4">
                      <Trash2 className="w-6 h-6 text-red-600 dark:text-red-500 shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-lg font-bold text-red-900 dark:text-red-100 mb-1">Danger Zone</h4>
                        <p className="text-sm text-red-800 dark:text-red-200">
                          Deleting this project is permanent and cannot be undone. All submittals associated with this
                          project will also be deleted.
                        </p>
                      </div>
                    </div>
                    <Button
                      onClick={() => setIsDeleteDialogOpen(true)}
                      className="bg-red-600 hover:bg-red-700 text-white font-semibold"
                    >
                      <Trash2 className="w-4 h-4 mr-2" />
                      Delete Project
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      <SubmittalDialog
        mode="create"
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        projectId={project?.id}
        projectName={project?.name}
        onSuccess={loadSubmittals}
      />

      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600 dark:text-red-500">
              <Trash2 className="w-5 h-5" />
              Delete Project
            </DialogTitle>
            <DialogDescription>
              This action cannot be undone. This will permanently delete the project and all associated submittals.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 rounded-lg p-4">
              <p className="text-sm font-semibold text-red-900 dark:text-red-100 mb-2">
                To confirm deletion, type the project name:
              </p>
              <p className="text-sm font-bold text-red-600 dark:text-red-400 mb-3">{project?.name}</p>
              <Input
                value={deleteConfirmationText}
                onChange={(e) => setDeleteConfirmationText(e.target.value)}
                placeholder="Type project name here"
                className="border-red-300 dark:border-red-800 focus:border-red-500 focus:ring-red-500"
              />
            </div>
            {error && (
              <div className="bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 rounded-lg p-3">
                <p className="text-sm text-red-800 dark:text-red-200">{error}</p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setIsDeleteDialogOpen(false)
                setDeleteConfirmationText("")
                setError(null)
              }}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleDeleteProject}
              disabled={deleteConfirmationText !== project?.name || isDeleting}
              className="bg-red-600 hover:bg-red-700 text-white font-bold"
            >
              <Trash2 className="w-4 h-4 mr-2" />
              {isDeleting ? "Deleting..." : "Delete Project Permanently"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Layout>
  )
}
