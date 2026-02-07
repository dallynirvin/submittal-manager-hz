"use client"

import { DialogFooter } from "@/components/ui/dialog"

import type React from "react"
import { useState, useEffect, useRef } from "react"
import {
  Folder,
  MapPin,
  Calendar,
  Users,
  CheckCircle,
  AlertCircle,
  Clock,
  Plus,
  ChevronRight,
  ChevronLeft,
} from "lucide-react"
import Layout from "@/components/dashboard/layout"
import { createBrowserClient } from "@/lib/supabase/client"
import type { Project } from "@/lib/types/submittal"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { ErrorMessage } from "@/components/ui/error-message"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import Link from "next/link"
import { DatePicker } from "@/components/ui/date-picker"
import { useTransition } from "react"
import { useRouter } from "next/navigation"

interface ProjectFormData {
  name: string
  location: string
  client_name: string
  start_date: string
  end_date: string
  timezone: string
  status: string
  client_reference: string
  storage_folder_path: string
}

export default function Projects() {
  const router = useRouter()
  const prefetchedIds = useRef<Set<string>>(new Set())

  const [projects, setProjects] = useState<Project[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [pendingProjectId, setPendingProjectId] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const [currentStep, setCurrentStep] = useState(1)
  const [formData, setFormData] = useState<ProjectFormData>({
    name: "",
    location: "",
    client_name: "",
    start_date: "",
    end_date: "",
    timezone: "America/New_York",
    status: "Active",
    client_reference: "",
    storage_folder_path: "",
  })
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof ProjectFormData, string>>>({})

  const supabase = createBrowserClient()

  useEffect(() => {
    fetchProjects()
  }, [])

  async function fetchProjects() {
    setIsLoading(true)
    setError(null)

    try {
      const { data: profile, error: profileError } = await supabase
        .from("user_profiles")
        .select("organization_id")
        .maybeSingle()

      if (profileError) {
        console.error("[v0] Profile error:", profileError)
        throw new Error("Unable to load your profile. Please try refreshing the page.")
      }

      if (!profile?.organization_id) {
        throw new Error("No organization found. Please complete your setup.")
      }

      const { data: projectsData, error: projectsError } = await supabase
        .from("projects")
        .select("*")
        .eq("organization_id", profile.organization_id)

      if (projectsError) throw projectsError

      const { data: submittalsData, error: submittalsError } = await supabase.from("submittals").select("*")

      if (submittalsError) throw submittalsError

      const projectsWithStats = (projectsData || []).map((project) => {
        const projectSubmittals = (submittalsData || []).filter((s) => s.project === project.name)
        const total = projectSubmittals.length
        const overdue = projectSubmittals.filter((s) => {
          const dueDate = new Date(s.due_date)
          return dueDate < new Date() && s.status !== "Approved"
        }).length

        let status = "On Track"
        if (overdue > 0) status = "At Risk"
        else if (projectSubmittals.some((s) => s.status === "Waiting" || s.status === "Unplanned"))
          status = "In Progress"
        if (projectSubmittals.every((s) => s.status === "Approved") && total > 0) status = "Completed"

        return {
          ...project,
          total,
          overdue,
          status,
        }
      })

      setProjects(projectsWithStats)
    } catch (err) {
      console.error("Error fetching projects:", err)
      const errorMessage = err instanceof Error ? err.message : "Failed to load projects"
      setError(errorMessage)
    } finally {
      setIsLoading(false)
    }
  }

  function validateStep(step: number): boolean {
    const errors: Partial<Record<keyof ProjectFormData, string>> = {}

    if (step === 1) {
      if (!formData.name.trim()) {
        errors.name = "Project name is required"
      }
    }

    if (step === 2) {
      if (formData.start_date && formData.end_date) {
        if (new Date(formData.start_date) > new Date(formData.end_date)) {
          errors.end_date = "End date must be after start date"
        }
      }
    }

    setFormErrors(errors)
    return Object.keys(errors).length === 0
  }

  function updateFormData(field: keyof ProjectFormData, value: string | number) {
    setFormData((prev) => ({ ...prev, [field]: value }))
    // Clear error for this field when user types
    if (formErrors[field]) {
      setFormErrors((prev) => {
        const updated = { ...prev }
        delete updated[field]
        return updated
      })
    }
  }

  function handleNext(e: React.MouseEvent<HTMLButtonElement>) {
    e.preventDefault()
    if (validateStep(currentStep)) {
      setCurrentStep((prev) => prev + 1)
    }
  }

  function handleBack(e: React.MouseEvent<HTMLButtonElement>) {
    e.preventDefault()
    setCurrentStep((prev) => prev - 1)
  }

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault()

    if (!validateStep(3)) return

    setIsSubmitting(true)
    setError(null)

    try {
      const { data: profile, error: profileError } = await supabase
        .from("user_profiles")
        .select("organization_id")
        .maybeSingle()

      if (profileError) throw profileError

      if (!profile?.organization_id) {
        throw new Error("No organization found. Please complete your setup.")
      }

      const { error: insertError } = await supabase.from("projects").insert({
        name: formData.name,
        location: formData.location || null,
        client_name: formData.client_name || null,
        start_date: formData.start_date || null,
        end_date: formData.end_date || null,
        timezone: formData.timezone || null,
        status: formData.status,
        client_reference: formData.client_reference || null,
        storage_folder_path: formData.storage_folder_path || null,
        organization_id: profile.organization_id,
        total: 0,
        overdue: 0,
        created_by_user_id: profile.user_id,
        archived: false,
      })

      if (insertError) throw insertError

      // Reset form
      setFormData({
        name: "",
        location: "",
        client_name: "",
        start_date: "",
        end_date: "",
        timezone: "America/New_York",
        status: "Active",
        client_reference: "",
        storage_folder_path: "",
      })
      setCurrentStep(1)
      setIsDialogOpen(false)

      await fetchProjects()
    } catch (err) {
      console.error("Error creating project:", err)
      const errorMessage = err instanceof Error ? err.message : "Failed to create project"
      setError(errorMessage)
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleDialogClose(open: boolean) {
    setIsDialogOpen(open)
    if (!open) {
      // Reset form when closing
      setFormData({
        name: "",
        location: "",
        client_name: "",
        start_date: "",
        end_date: "",
        timezone: "America/New_York",
        status: "Active",
        client_reference: "",
        storage_folder_path: "",
      })
      setCurrentStep(1)
      setFormErrors({})
    }
  }

  function getStatusIcon(status: string) {
    switch (status) {
      case "Completed":
        return <CheckCircle className="w-4 h-4 text-green-600 dark:text-green-400" />
      case "At Risk":
        return <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400" />
      case "On Hold":
        return <Clock className="w-4 h-4 text-yellow-600 dark:text-yellow-400" />
      default:
        return <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
    }
  }

  function getStatusColor(status: string) {
    switch (status) {
      case "Completed":
        return "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300"
      case "At Risk":
        return "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300"
      case "On Hold":
        return "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-300"
      default:
        return "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400"
    }
  }

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Projects</h1>
            <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
              View and manage all your construction projects
            </p>
          </div>
          <Button onClick={() => setIsDialogOpen(true)} className="bg-blue-600 hover:bg-blue-700 h-9 gap-2">
            <Plus className="w-4 h-4" />
            New Project
          </Button>
        </div>

        {error && <ErrorMessage title="Failed to Load Projects" message={error} onRetry={fetchProjects} />}

        {isLoading && !error && (
          <div className="flex items-center justify-center py-12">
            <LoadingSpinner size="lg" text="Loading projects..." />
          </div>
        )}

        {!isLoading && !error && (
          <>
            {projects.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {projects.map((project) => (
                  <Link
                    key={project.id}
                    href={`/projects/${project.id}`}
                    onMouseEnter={() => {
                      if (!prefetchedIds.current.has(project.id)) {
                        if (process.env.NODE_ENV === 'development') {
                          console.log(`[v0] Prefetch: /projects/${project.id}`)
                        }
                        prefetchedIds.current.add(project.id)
                        router.prefetch(`/projects/${project.id}`)
                      }
                    }}
                    onFocus={() => {
                      if (!prefetchedIds.current.has(project.id)) {
                        if (process.env.NODE_ENV === 'development') {
                          console.log(`[v0] Prefetch (focus): /projects/${project.id}`)
                        }
                        prefetchedIds.current.add(project.id)
                        router.prefetch(`/projects/${project.id}`)
                      }
                    }}
                    onClick={() => {
                      if (process.env.NODE_ENV === 'development') {
                        console.log(`[v0] Click: Setting pending for ${project.id}`)
                      }
                      setPendingProjectId(project.id)
                      startTransition(() => {})
                    }}
                  >
                    <div
                      className={`bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6 hover:border-blue-300 dark:hover:border-blue-700 transition-colors cursor-pointer ${
                        pendingProjectId === project.id ? "opacity-60 ring-2 ring-blue-500" : ""
                      }`}
                    >
                      <div className="flex items-start gap-3 mb-4">
                        <div className="p-2 bg-blue-50 dark:bg-blue-950/20 rounded-lg">
                          <Folder className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                        </div>
                        <div className="flex-1">
                          <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-1">{project.name}</h3>
                          <div
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(project.status)}`}
                          >
                            {getStatusIcon(project.status)}
                            {project.status}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-3 mb-4">
                        <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                          <MapPin className="w-4 h-4" />
                          <span>{project.location || "Location TBD"}</span>
                        </div>
                        <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                          <Calendar className="w-4 h-4" />
                          <span>
                            {project.start_date && project.end_date
                              ? `${new Date(project.start_date).getFullYear()} - ${new Date(project.end_date).getFullYear()}`
                              : project.start_date
                                ? new Date(project.start_date).getFullYear()
                                : "2025"}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                          <Users className="w-4 h-4" />
                          <span>{project.client_name || "Team: 4-6 members"}</span>
                        </div>
                      </div>

                      <div className="pt-4 border-t border-gray-200 dark:border-gray-800 grid grid-cols-2 gap-4">
                        <div>
                          <p className="text-xs text-gray-600 dark:text-gray-400 mb-1">Total Submittals</p>
                          <p className="text-lg font-semibold text-gray-900 dark:text-white">{project.total}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-600 dark:text-gray-400 mb-1">Overdue</p>
                          <p
                            className={`text-lg font-semibold ${project.overdue > 0 ? "text-red-600 dark:text-red-400" : "text-gray-900 dark:text-white"}`}
                          >
                            {project.overdue}
                          </p>
                        </div>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="text-center py-12 text-gray-600 dark:text-gray-400">
                No projects found. Create your first project to get started.
              </div>
            )}
          </>
        )}
      </div>

      <Dialog open={isDialogOpen} onOpenChange={handleDialogClose}>
        <DialogContent className="sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>Create New Project</DialogTitle>
            <DialogDescription>
              Step {currentStep} of 3:{" "}
              {currentStep === 1
                ? "Basic Information"
                : currentStep === 2
                  ? "Timeline & Defaults"
                  : "Additional Details"}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateProject}>
            <div className="space-y-4 py-4">
              {/* Step 1: Basic Information */}
              {currentStep === 1 && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="project-name">
                      Project Name <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="project-name"
                      value={formData.name}
                      onChange={(e) => updateFormData("name", e.target.value)}
                      placeholder="e.g., Downtown Office Tower"
                      disabled={isSubmitting}
                      className={formErrors.name ? "border-red-500" : ""}
                    />
                    {formErrors.name && <p className="text-xs text-red-500">{formErrors.name}</p>}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="location">Location</Label>
                    <Input
                      id="location"
                      value={formData.location}
                      onChange={(e) => updateFormData("location", e.target.value)}
                      placeholder="e.g., 123 Main St, New York, NY"
                      disabled={isSubmitting}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="client-name">Client Name</Label>
                    <Input
                      id="client-name"
                      value={formData.client_name}
                      onChange={(e) => updateFormData("client_name", e.target.value)}
                      placeholder="e.g., Acme Construction Co."
                      disabled={isSubmitting}
                    />
                  </div>
                </>
              )}

              {/* Step 2: Timeline & Defaults */}
              {currentStep === 2 && (
                <>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="start-date">Start Date</Label>
                      <DatePicker
                        value={formData.start_date}
                        onChange={(date) => updateFormData("start_date", date)}
                        placeholder="Select start date"
                        disabled={isSubmitting}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="end-date">End Date</Label>
                      <DatePicker
                        value={formData.end_date}
                        onChange={(date) => updateFormData("end_date", date)}
                        placeholder="Select end date"
                        disabled={isSubmitting}
                        className={formErrors.end_date ? "border-red-500" : ""}
                      />
                      {formErrors.end_date && <p className="text-xs text-red-500">{formErrors.end_date}</p>}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="timezone">Timezone</Label>
                    <Select value={formData.timezone} onValueChange={(value) => updateFormData("timezone", value)}>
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
                </>
              )}

              {/* Step 3: Additional Details */}
              {currentStep === 3 && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="status">Project Status</Label>
                    <Select value={formData.status} onValueChange={(value) => updateFormData("status", value)}>
                      <SelectTrigger id="status">
                        <SelectValue placeholder="Select status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Active">Active</SelectItem>
                        <SelectItem value="On Hold">On Hold</SelectItem>
                        <SelectItem value="Completed">Completed</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="client-reference">Client Reference / Contract Number</Label>
                    <Input
                      id="client-reference"
                      value={formData.client_reference}
                      onChange={(e) => updateFormData("client_reference", e.target.value)}
                      placeholder="e.g., CON-2025-123456"
                      disabled={isSubmitting}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="storage-folder">Storage Folder Path</Label>
                    <Input
                      id="storage-folder"
                      value={formData.storage_folder_path}
                      onChange={(e) => updateFormData("storage_folder_path", e.target.value)}
                      placeholder="e.g., /Projects/Downtown-Tower"
                      disabled={isSubmitting}
                    />
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Optional path to the cloud storage folder for this project
                    </p>
                  </div>

                  {/* Summary of entered data */}
                  <div className="mt-6 p-4 bg-gray-50 dark:bg-gray-800/50 rounded-lg border border-gray-200 dark:border-gray-700">
                    <h4 className="text-sm font-semibold text-gray-900 dark:text-white mb-3">Project Summary</h4>
                    <dl className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <dt className="text-gray-600 dark:text-gray-400">Name:</dt>
                        <dd className="font-medium text-gray-900 dark:text-white">{formData.name}</dd>
                      </div>
                      {formData.location && (
                        <div className="flex justify-between">
                          <dt className="text-gray-600 dark:text-gray-400">Location:</dt>
                          <dd className="font-medium text-gray-900 dark:text-white">{formData.location}</dd>
                        </div>
                      )}
                      {formData.client_name && (
                        <div className="flex justify-between">
                          <dt className="text-gray-600 dark:text-gray-400">Client:</dt>
                          <dd className="font-medium text-gray-900 dark:text-white">{formData.client_name}</dd>
                        </div>
                      )}
                      {(formData.start_date || formData.end_date) && (
                        <div className="flex justify-between">
                          <dt className="text-gray-600 dark:text-gray-400">Timeline:</dt>
                          <dd className="font-medium text-gray-900 dark:text-white">
                            {formData.start_date ? new Date(formData.start_date).toLocaleDateString() : "TBD"} -{" "}
                            {formData.end_date ? new Date(formData.end_date).toLocaleDateString() : "TBD"}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </div>
                </>
              )}
            </div>

            <DialogFooter className="gap-2">
              {currentStep > 1 && (
                <Button type="button" variant="outline" onClick={handleBack} disabled={isSubmitting}>
                  <ChevronLeft className="w-4 h-4 mr-1" />
                  Back
                </Button>
              )}
              {currentStep < 3 ? (
                <Button type="button" onClick={handleNext} disabled={isSubmitting}>
                  Next
                  <ChevronRight className="w-4 h-4 ml-1" />
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsDialogOpen(false)}
                    disabled={isSubmitting}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isSubmitting}>
                    {isSubmitting ? "Creating..." : "Create Project"}
                  </Button>
                </>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Layout>
  )
}
