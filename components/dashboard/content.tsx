"use client"

import type React from "react"
import {
  Calendar,
  AlertCircle,
  CheckCircle2,
  Clock,
  ChevronRight,
  Plus,
  RefreshCw,
  ChevronLeft,
  Pencil,
  Trash2,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SubmittalStatusBadge } from "@/components/ui/submittal-status-badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { ErrorMessage } from "@/components/ui/error-message"
import { DatePicker } from "@/components/ui/date-picker"
import { SubmittalDialog } from "./submittal-dialog"
import {
  type SubmittalStatus,
  SUBMITTAL_STATUSES,
  type Submittal,
  type Project,
  getStatusColor,
} from "@/lib/types/submittal"
import { useState, useMemo, useEffect } from "react"
import { createClient as createBrowserClient } from "@/lib/supabase/client"
import { calculateDueDate, calculateDaysUntilDue, formatDate } from "@/lib/utils/date-helpers"

// Module-level Supabase client (singleton reuse)
const supabase = createBrowserClient()

const KPICard = ({ icon: Icon, label, value, trend, subtext, variant = "default", isRefreshing = false }: any) => {
  const variants: any = {
    default: "bg-white dark:bg-[#1a1a1f] border-blue-200 dark:border-blue-900/30",
    warning: "bg-white dark:bg-[#1a1a1f] border-red-200 dark:border-red-900/30",
  }

  return (
    <div
      className={`rounded-lg p-5 border flex items-center gap-4 transition-opacity ${variants[variant]} ${isRefreshing ? "opacity-50" : ""}`}
    >
      <div className="p-3 bg-blue-50 dark:bg-blue-950/20 rounded-lg">
        <Icon className="w-6 h-6 text-blue-600 dark:text-blue-400" />
      </div>
      <div className="flex-1">
        <p className="text-sm text-gray-600 dark:text-gray-400">{label}</p>
        <p className="text-3xl font-bold text-gray-900 dark:text-white mt-1">{isRefreshing ? "..." : value}</p>
        {subtext && <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">{subtext}</p>}
        {trend && <p className="text-xs text-green-600 dark:text-green-400 mt-1">{trend}</p>}
      </div>
    </div>
  )
}

export default function Content() {
  const [selectedStatus, setSelectedStatus] = useState<SubmittalStatus | "all">("all")
  const [selectedProject, setSelectedProject] = useState<string>("all")
  const [dateRange, setDateRange] = useState<string>("30")

  const [submittals, setSubmittals] = useState<Submittal[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)

  const [calendarDate, setCalendarDate] = useState(new Date())

  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false)
  const [editingSubmittal, setEditingSubmittal] = useState<Submittal | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [submittalToDelete, setSubmittalToDelete] = useState<Submittal | null>(null)
  const [formData, setFormData] = useState({
    title: "",
    project: "",
    anchor_date: "",
    lead_time: "",
  })

  const [kpiData, setKpiData] = useState({
    activeSubmittals: 0,
    futureSubmittals: 0,
    overdueSubmittals: 0,
    inFulfillment: 0,
  })

  const [error, setError] = useState<string | null>(null)
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})

  const [organizationId, setOrganizationId] = useState<string | null>(null)

  const calendarData = useMemo(() => {
    const year = calendarDate.getFullYear()
    const month = calendarDate.getMonth()
    const daysInMonth = new Date(year, month + 1, 0).getDate()

    const submittalsByDay: Record<number, { count: number; status: SubmittalStatus }> = {}

    submittals
      .filter((submittal) => submittal.status !== "Unplanned")
      .forEach((submittal) => {
        const dueDate = calculateDueDate(submittal.anchor_date, submittal.lead_time)
        if (dueDate.getMonth() === month && dueDate.getFullYear() === year) {
          const day = dueDate.getDate()
          if (!submittalsByDay[day]) {
            submittalsByDay[day] = { count: 0, status: submittal.status }
          }
          submittalsByDay[day].count++
        }
      })

    return {
      days: Array.from({ length: daysInMonth }, (_, i) => {
        const day = i + 1
        const submittal = submittalsByDay[day]
        return {
          day,
          submittals: submittal?.count || 0,
          status: submittal?.status,
        }
      }),
      monthName: calendarDate.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
    }
  }, [submittals, calendarDate])

  const fetchData = async () => {
    setError(null)

    try {
      // Get current user (no retry loop - rely on singleton stability)
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser()

      if (userError || !user) {
        console.error("[v0] Auth error:", userError)
        throw new Error("You must be signed in to view the dashboard")
      }

      const { data: profile, error: profileError } = await supabase
        .from("user_profiles")
        .select("organization_id")
        .eq("id", user.id)
        .single()

      if (profileError) {
        console.error("[v0] Profile query error:", profileError)
        throw new Error("Unable to load your profile. Please try refreshing the page or contact support.")
      }

      if (!profile || !profile.organization_id) {
        throw new Error(
          "We couldn't determine your organization. Please complete organization setup or contact support.",
        )
      }

      const orgId = profile.organization_id
      setOrganizationId(orgId)

      const { data: submittalsData, error: submittalsError } = await supabase
        .from("submittals")
        .select("*")
        .eq("organization_id", orgId)
        .order("due_date", { ascending: true })

      if (submittalsError) {
        console.error("[v0] Error fetching submittals:", submittalsError)
        throw new Error(`Failed to load submittals: ${submittalsError.message}`)
      }

      const submittalsWithComputedDates = (submittalsData || []).map((s) => {
        const computedDueDate = calculateDueDate(s.anchor_date, s.lead_time)
        return {
          ...s,
          computed_due_date: computedDueDate,
        }
      })

      setSubmittals(submittalsWithComputedDates)

      const now = new Date()
      now.setHours(0, 0, 0, 0)

      const activeCount = submittalsWithComputedDates.filter((s) => s.status === "Active").length

      const futureCount = submittalsWithComputedDates.filter((s) => {
        const dueDate = calculateDueDate(s.anchor_date, s.lead_time)
        return dueDate >= now
      }).length

      const overdueCount = submittalsWithComputedDates.filter((s) => {
        const dueDate = calculateDueDate(s.anchor_date, s.lead_time)
        return dueDate < now && s.status !== "Approved" && s.status !== "Rejected"
      }).length

      const inFulfillmentCount = submittalsWithComputedDates.filter(
        (s) => s.status === "Active" || s.status === "Pending" || s.status === "Waiting",
      ).length

      setKpiData({
        activeSubmittals: activeCount,
        futureSubmittals: futureCount,
        overdueSubmittals: overdueCount,
        inFulfillment: inFulfillmentCount,
      })

      const { data: projectsData, error: projectsError } = await supabase
        .from("projects")
        .select("*")
        .eq("organization_id", orgId)
        .order("name", { ascending: true })

      if (projectsError) {
        console.error("[v0] Error fetching projects:", projectsError)
        throw new Error(`Failed to load projects: ${projectsError.message}`)
      }

      const projectsWithStats = (projectsData || []).map((project) => {
        const projectSubmittals = submittalsWithComputedDates.filter(
          (s) => s.project === project.name || s.project_id === project.id,
        )

        const totalSubmittals = projectSubmittals.length
        const overdueSubmittals = projectSubmittals.filter((s) => {
          const dueDate = calculateDueDate(s.anchor_date, s.lead_time)
          return dueDate < now && s.status !== "Approved" && s.status !== "Rejected"
        }).length

        let projectStatus = "On Track"
        if (overdueSubmittals > 0) {
          projectStatus = "At Risk"
        } else if (projectSubmittals.some((s) => s.status === "Waiting" || s.status === "Unplanned")) {
          projectStatus = "In Progress"
        } else if (projectSubmittals.every((s) => s.status === "Approved")) {
          projectStatus = "Completed"
        }

        return {
          ...project,
          total: totalSubmittals,
          overdue: overdueSubmittals,
          status: projectStatus,
        }
      })

      setProjects(projectsWithStats)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An unexpected error occurred"
      setError(errorMessage)
      console.error("[v0] Error in fetchData:", err)
    }
  }

  useEffect(() => {
    const loadData = async () => {
      await fetchData()
      setIsLoading(false)
    }
    loadData()
  }, [])

  const handleRefresh = async () => {
    setIsRefreshing(true)
    await fetchData()
    setIsRefreshing(false)
  }

  const uniqueProjects = useMemo(() => {
    return Array.from(new Set(submittals.map((s) => s.project)))
  }, [submittals])

  const filteredSubmittals = useMemo(() => {
    const now = new Date()

    return submittals.filter((item) => {
      const matchesStatus = selectedStatus === "all" || item.status === selectedStatus

      let matchesProject = false
      if (selectedProject === "all") {
        matchesProject = true
      } else {
        // Find the selected project object to get its ID
        const selectedProjectObj = projects.find((p) => p.name === selectedProject)
        if (selectedProjectObj) {
          // Match by either project name or project_id
          matchesProject = item.project === selectedProject || item.project_id === selectedProjectObj.id
        } else {
          // Fallback to name matching if project not found in projects list
          matchesProject = item.project === selectedProject
        }
      }

      const dueDate = calculateDueDate(item.anchor_date, item.lead_time)

      let matchesDateRange = true

      if (dateRange === "all") {
        matchesDateRange = true
      } else if (dateRange === "future") {
        matchesDateRange = dueDate >= now
      } else {
        const daysAhead = Number.parseInt(dateRange)
        const futureDate = new Date(now)
        futureDate.setDate(now.getDate() + daysAhead)
        matchesDateRange = dueDate >= now && dueDate <= futureDate
      }

      return matchesStatus && matchesProject && matchesDateRange
    })
  }, [submittals, selectedStatus, selectedProject, dateRange, projects])

  const goToPreviousMonth = () => {
    setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1, 1))
  }

  const goToNextMonth = () => {
    setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1, 1))
  }

  const goToCurrentMonth = () => {
    setCalendarDate(new Date())
  }

  const statusesInMonth = useMemo(() => {
    const uniqueStatuses = new Set<SubmittalStatus>()
    calendarData.days.forEach((day) => {
      if (day.status) {
        uniqueStatuses.add(day.status)
      }
    })
    return Array.from(uniqueStatuses)
  }, [calendarData])

  const statusCountsInMonth = useMemo(() => {
    const counts: Record<SubmittalStatus, number> = {} as Record<SubmittalStatus, number>

    const year = calendarDate.getFullYear()
    const month = calendarDate.getMonth()

    submittals
      .filter((submittal) => submittal.status !== "Unplanned")
      .forEach((submittal) => {
        const dueDate = calculateDueDate(submittal.anchor_date, submittal.lead_time)
        if (dueDate.getMonth() === month && dueDate.getFullYear() === year) {
          if (!counts[submittal.status]) {
            counts[submittal.status] = 0
          }
          counts[submittal.status]++
        }
      })

    return counts
  }, [submittals, calendarDate])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormErrors({})
    setIsSubmitting(true)
    setError(null)

    try {
      // Validate required fields
      const errors: Record<string, string> = {}

      if (!formData.title || formData.title.trim() === "") {
        errors.title = "Please enter a submittal title"
      }

      if (!formData.project || formData.project.trim() === "") {
        errors.project = projects.length === 0 
          ? "No projects available. Please create a project first." 
          : "Please select a project"
      }

      if (!formData.anchor_date || formData.anchor_date.trim() === "") {
        errors.anchor_date = "Please select an anchor date"
      }

      // If there are validation errors, show them and don't submit
      if (Object.keys(errors).length > 0) {
        setFormErrors(errors)
        setIsSubmitting(false)
        return
      }

      const anchorDate = new Date(formData.anchor_date)

      if (isNaN(anchorDate.getTime())) {
        setFormErrors({ anchor_date: "Invalid anchor date selected" })
        setIsSubmitting(false)
        return
      }

      const leadTimeDays = Number.parseInt(formData.lead_time) || 0

      const dueDate = calculateDueDate(formData.anchor_date, leadTimeDays)

      if (!organizationId) {
        throw new Error("Unable to determine your organization. Please try refreshing the page.")
      }

      // Get project ID from selected project name
      const { data: projectData, error: projectError } = await supabase
        .from("projects")
        .select("id")
        .eq("name", formData.project)
        .single()

      if (projectError || !projectData?.id) {
        throw new Error("Selected project not found. Please refresh and try again.")
      }

      const { error } = await supabase.from("submittals").insert([
        {
          title: formData.title,
          project: formData.project,
          project_id: projectData.id,
          organization_id: organizationId,
          due_date: dueDate.toISOString().split("T")[0],
          anchor_date: formData.anchor_date,
          lead_time: leadTimeDays,
          status: "Unplanned",
        },
      ])

      if (error) {
        console.error("[v0] Error creating submittal:", error)
        throw new Error("Failed to create submittal. Please check your input and try again.")
      }

      setFormData({
        title: "",
        project: "",
        anchor_date: "",
        lead_time: "",
      })
      setFormErrors({})
      setIsDialogOpen(false)
      await fetchData()
    } catch (error) {
      console.error("[v0] Error creating submittal:", error)
      const errorMessage = error instanceof Error ? error.message : "Failed to create submittal"
      setError(errorMessage)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleEditSubmittal = (submittal: Submittal) => {
    setEditingSubmittal(submittal)
    setIsEditDialogOpen(true)
  }

  const handleDeleteSubmittal = async (submittal: Submittal) => {
    setSubmittalToDelete(submittal)
    setIsDeleteDialogOpen(true)
  }

  const confirmDeleteSubmittal = async () => {
    if (!submittalToDelete) return

    setIsSubmitting(true)

    try {
      const { error } = await supabase.from("submittals").delete().eq("id", submittalToDelete.id)

      if (error) {
        console.error("[v0] Error deleting submittal:", error)
        throw new Error("Failed to delete submittal. Please try again.")
      }

      setIsDeleteDialogOpen(false)
      setSubmittalToDelete(null)
      await fetchData()
    } catch (error) {
      console.error("Error deleting submittal:", error)
      const errorMessage = error instanceof Error ? error.message : "Failed to delete submittal"
      alert(errorMessage)
    } finally {
      setIsSubmitting(false)
    }
  }

  if (error && !isLoading) {
    return (
      <div className="p-6">
        <ErrorMessage
          title="Failed to Load Dashboard"
          message={error}
          onRetry={() => {
            setIsLoading(true)
            fetchData().finally(() => setIsLoading(false))
          }}
        />
      </div>
    )
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" text="Loading dashboard..." />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard
          icon={CheckCircle2}
          label="Active Submittals"
          value={isLoading ? "..." : kpiData.activeSubmittals}
          trend={kpiData.activeSubmittals > 0 ? `${kpiData.activeSubmittals} in progress` : undefined}
          isRefreshing={isRefreshing}
        />
        <KPICard
          icon={Clock}
          label="Future Submittals"
          value={isLoading ? "..." : kpiData.futureSubmittals}
          subtext={kpiData.futureSubmittals > 0 ? "Due in the future" : "No future submittals"}
          isRefreshing={isRefreshing}
        />
        <KPICard
          icon={AlertCircle}
          label="Overdue Submittals"
          value={isLoading ? "..." : kpiData.overdueSubmittals}
          variant="warning"
          subtext={kpiData.overdueSubmittals > 0 ? "Requires immediate attention" : "All caught up!"}
          isRefreshing={isRefreshing}
        />
        <KPICard
          icon={Calendar}
          label="In Fulfillment"
          value={isLoading ? "..." : kpiData.inFulfillment}
          subtext="Active, Pending, or Waiting"
          isRefreshing={isRefreshing}
        />
      </div>

      <div className="bg-white dark:bg-[#1a1a1f] rounded-lg p-4 border border-gray-200 dark:border-gray-800 flex flex-wrap items-center gap-3">
        <Select value={selectedProject} onValueChange={setSelectedProject}>
          <SelectTrigger className="w-40 h-9 text-sm">
            <SelectValue placeholder="Project" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Projects</SelectItem>
            {projects.map((project) => (
              <SelectItem key={project.id} value={project.name}>
                {project.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={selectedStatus} onValueChange={(value) => setSelectedStatus(value as SubmittalStatus | "all")}>
          <SelectTrigger className="w-48 h-9 text-sm">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            {SUBMITTAL_STATUSES.map((status) => (
              <SelectItem key={status} value={status}>
                {status}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={dateRange} onValueChange={setDateRange}>
          <SelectTrigger className="w-40 h-9 text-sm">
            <SelectValue placeholder="Date Range" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7">Next 7 days</SelectItem>
            <SelectItem value="30">Next 30 days</SelectItem>
            <SelectItem value="90">Next 90 days</SelectItem>
            <SelectItem value="future">All Future</SelectItem>
            <SelectItem value="all">Show All</SelectItem>
          </SelectContent>
        </Select>

        <Button
          variant="outline"
          size="sm"
          onClick={handleRefresh}
          disabled={isRefreshing}
          className="h-9 gap-2 bg-transparent"
        >
          <RefreshCw className={`w-4 h-4 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>

        <div className="ml-auto">
          <Button onClick={() => setIsDialogOpen(true)} className="bg-blue-600 hover:bg-blue-700 h-9 gap-2">
            <Plus className="w-4 h-4" />
            New Submittal
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 overflow-hidden">
          <div className="p-5 border-b border-gray-200 dark:border-gray-800">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">Submittals</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-800/50 border-b border-gray-200 dark:border-gray-800">
                <tr>
                  <th className="px-5 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">Due Date</th>
                  <th className="px-5 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">
                    Submittal Title
                  </th>
                  <th className="px-5 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">Project</th>
                  <th className="px-5 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">Status</th>
                  <th className="px-5 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">Days until due</th>
                  <th className="px-5 py-3 text-center font-semibold text-gray-700 dark:text-gray-300">Action</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-gray-500 dark:text-gray-400">
                      Loading submittals...
                    </td>
                  </tr>
                ) : filteredSubmittals.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-gray-500 dark:text-gray-400">
                      {submittals.length === 0
                        ? "No submittals found for your organization"
                        : selectedProject !== "all"
                          ? `No submittals found for project "${selectedProject}"`
                          : "No submittals match the current filters"}
                    </td>
                  </tr>
                ) : (
                  filteredSubmittals.map((item) => {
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
                        <td className="px-5 py-3 text-gray-600 dark:text-gray-400">{item.project}</td>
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
                          <button
                            onClick={() => handleEditSubmittal(item)}
                            className="text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300"
                          >
                            <Pencil className="w-4 h-4 inline" />
                          </button>
                          <button
                            onClick={() => handleDeleteSubmittal(item)}
                            className="text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 ml-2"
                          >
                            <Trash2 className="w-4 h-4 inline" />
                          </button>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">Submittals Calendar</h3>
              <Button
                variant="ghost"
                size="sm"
                onClick={goToCurrentMonth}
                className="h-7 text-xs text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300"
              >
                Today
              </Button>
            </div>
            <div className="space-y-3">
              <div className="flex items-center justify-between mb-3">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={goToPreviousMonth}
                  className="h-8 w-8 p-0 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <div className="text-sm font-semibold text-gray-900 dark:text-white">{calendarData.monthName}</div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={goToNextMonth}
                  className="h-8 w-8 p-0 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
              <div className="grid grid-cols-7 gap-2 text-xs">
                {["S", "M", "T", "W", "T", "F", "S"].map((day) => (
                  <div key={day} className="text-center font-semibold text-gray-500 py-1">
                    {day}
                  </div>
                ))}
                {calendarData.days.map((day) => (
                  <div key={day.day} className="text-center relative">
                    <div
                      className={`p-2 rounded text-gray-600 dark:text-gray-400 ${day.submittals > 0 ? "font-semibold" : ""}`}
                    >
                      {day.day}
                    </div>
                    {day.submittals > 0 && (
                      <div
                        style={{
                          backgroundColor: getStatusColor(day.status!),
                        }}
                        className="absolute bottom-0 left-1/2 transform -translate-x-1/2 w-1.5 h-1.5 rounded-full"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-800 space-y-2">
              {statusesInMonth.length > 0 ? (
                statusesInMonth.map((status) => (
                  <div key={status} className="flex items-center gap-2 text-xs">
                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: getStatusColor(status) }} />
                    <span className="text-gray-600 dark:text-gray-400">{status}</span>
                    <span className="ml-auto font-semibold text-gray-900 dark:text-white">
                      {statusCountsInMonth[status] || 0}
                    </span>
                  </div>
                ))
              ) : (
                <div className="text-xs text-gray-500 dark:text-gray-400 text-center py-2">
                  No submittals this month
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 overflow-hidden">
        <div className="p-5 border-b border-gray-200 dark:border-gray-800">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">Project Overview</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800/50 border-b border-gray-200 dark:border-gray-800">
              <tr>
                <th className="px-5 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">Project Name</th>
                <th className="px-5 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">Total Submittals</th>
                <th className="px-5 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">Overdue</th>
                <th className="px-5 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">Status</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={4} className="px-5 py-8 text-center text-gray-500 dark:text-gray-400">
                    Loading projects...
                  </td>
                </tr>
              ) : projects.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-8 text-center text-gray-500 dark:text-gray-400">
                    No projects found for your organization
                  </td>
                </tr>
              ) : (
                projects.map((project) => (
                  <tr
                    key={project.id}
                    className="border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors"
                  >
                    <td className="px-5 py-3 text-gray-900 dark:text-gray-100 font-medium">{project.name}</td>
                    <td className="px-5 py-3 text-gray-900 dark:text-gray-100 font-semibold">{project.total}</td>
                    <td className="px-5 py-3 text-red-600 dark:text-red-400 font-medium">{project.overdue}</td>
                    <td className="px-5 py-3">
                      <Badge
                        className={
                          project.status === "Completed"
                            ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300"
                            : project.status === "At Risk"
                              ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300"
                              : project.status === "In Progress"
                                ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                                : "bg-gray-100 text-gray-700 dark:bg-gray-900/30 dark:text-gray-300"
                        }
                      >
                        {project.status}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Create New Submittal</DialogTitle>
            <DialogDescription>Add a new submittal to your project. Fill in the details below.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit}>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="title">Submittal Title</Label>
                <Input
                  id="title"
                  placeholder="Enter submittal title"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="project">Project</Label>
                <Select
                  value={formData.project || ""}
                  onValueChange={(value) => {
                    setFormData((prev) => ({ ...prev, project: value }))
                    setFormErrors((prev) => ({ ...prev, project: "" }))
                  }}
                >
                  <SelectTrigger id="project" className={formErrors.project ? "border-red-500" : ""}>
                    <SelectValue placeholder="Select project" />
                  </SelectTrigger>
                  <SelectContent>
                    {projects.length === 0 ? (
                      <SelectItem disabled value="no-projects">
                        No projects available
                      </SelectItem>
                    ) : (
                      projects.map((project) => (
                        <SelectItem key={project.id} value={project.name}>
                          {project.name}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
                {formErrors.project && (
                  <p className="text-sm text-red-600 dark:text-red-400 flex items-center gap-1">
                    <AlertCircle className="w-4 h-4" />
                    {formErrors.project}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="anchor_date">Anchor Date</Label>
                  <DatePicker
                    value={formData.anchor_date}
                    onChange={(date) => setFormData({ ...formData, anchor_date: date })}
                    placeholder="Select anchor date"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="lead_time">Lead Time (days)</Label>
                  <Input
                    id="lead_time"
                    type="number"
                    placeholder="0"
                    value={formData.lead_time}
                    onChange={(e) => setFormData({ ...formData, lead_time: e.target.value })}
                    required
                    min="0"
                  />
                </div>
              </div>

              <p className="text-xs text-gray-500 dark:text-gray-400">
                Due date will be calculated as: Anchor Date - Lead Time
              </p>
            </div>
            <DialogFooter>
              <Button 
                type="button" 
                variant="outline" 
                onClick={() => {
                  setIsDialogOpen(false)
                  setFormData({ title: "", project: "", anchor_date: "", lead_time: "" })
                  setFormErrors({})
                  setError(null)
                }} 
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button 
                type="submit" 
                disabled={isSubmitting || !formData.project || !formData.title || !formData.anchor_date}
              >
                {isSubmitting ? "Creating..." : "Create Submittal"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <SubmittalDialog
        mode="edit"
        open={isEditDialogOpen}
        onOpenChange={setIsEditDialogOpen}
        initialSubmittal={
          editingSubmittal
            ? {
                id: editingSubmittal.id,
                title: editingSubmittal.title,
                anchor_date: editingSubmittal.anchor_date,
                lead_time: editingSubmittal.lead_time,
              }
            : undefined
        }
        onSuccess={fetchData}
      />

      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Delete Submittal?</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete "{submittalToDelete?.title}"? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setIsDeleteDialogOpen(false)
                setSubmittalToDelete(null)
              }}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={confirmDeleteSubmittal} disabled={isSubmitting}>
              {isSubmitting ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
