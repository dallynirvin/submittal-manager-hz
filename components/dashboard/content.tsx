"use client"

import { Calendar, AlertCircle, CheckCircle2, Clock, ChevronRight, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SubmittalStatusBadge } from "@/components/ui/submittal-status-badge"
import { type SubmittalStatus, SUBMITTAL_STATUSES, type Submittal, getStatusColor } from "@/lib/types/submittal"
import { useState, useMemo } from "react"

const KPICard = ({ icon: Icon, label, value, trend, subtext, variant = "default" }: any) => {
  const variants: any = {
    default: "bg-white dark:bg-[#1a1a1f] border-blue-200 dark:border-blue-900/30",
    warning: "bg-white dark:bg-[#1a1a1f] border-red-200 dark:border-red-900/30",
  }

  return (
    <div className={`rounded-lg p-5 border flex items-center gap-4 ${variants[variant]}`}>
      <div className="p-3 bg-blue-50 dark:bg-blue-950/20 rounded-lg">
        <Icon className="w-6 h-6 text-blue-600 dark:text-blue-400" />
      </div>
      <div className="flex-1">
        <p className="text-sm text-gray-600 dark:text-gray-400">{label}</p>
        <p className="text-3xl font-bold text-gray-900 dark:text-white mt-1">{value}</p>
        {subtext && <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">{subtext}</p>}
        {trend && <p className="text-xs text-green-600 dark:text-green-400 mt-1">{trend}</p>}
      </div>
    </div>
  )
}

const useCalendarDays = () => {
  return useMemo(() => {
    const now = new Date()
    const year = now.getFullYear()
    const month = now.getMonth()
    const daysInMonth = new Date(year, month + 1, 0).getDate()

    // Sample submittal dates with statuses
    const submittalDates: Record<number, { count: number; status: SubmittalStatus }> = {
      3: { count: 2, status: "Upcoming" },
      5: { count: 1, status: "Upcoming" },
      8: { count: 3, status: "Upcoming" },
      10: { count: 1, status: "Waiting" },
      13: { count: 2, status: "Active" },
      15: { count: 1, status: "Pending" },
      18: { count: 1, status: "Planned" },
      22: { count: 2, status: "Upcoming" },
      27: { count: 1, status: "Active" },
    }

    return {
      days: Array.from({ length: daysInMonth }, (_, i) => {
        const day = i + 1
        const submittal = submittalDates[day]
        return {
          day,
          submittals: submittal?.count || 0,
          status: submittal?.status,
        }
      }),
      monthName: now.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
    }
  }, [])
}

const submittalData: Submittal[] = [
  {
    id: 1,
    dueDate: "2025-01-10",
    title: "HVAC System Specification",
    project: "West Tower",
    status: "Upcoming",
    leadTime: "8 days",
    startDate: "2025-01-02",
  },
  {
    id: 2,
    dueDate: "2025-01-12",
    title: "Electrical Panel Drawings",
    project: "Metro Bridge",
    status: "Active",
    leadTime: "10 days",
    startDate: "2025-01-02",
  },
  {
    id: 3,
    dueDate: "2025-01-15",
    title: "Structural Steel Details",
    project: "Tech Park",
    status: "Pending",
    leadTime: "13 days",
    startDate: "2025-01-02",
  },
  {
    id: 4,
    dueDate: "2025-01-05",
    title: "Plumbing Riser Diagram",
    project: "West Tower",
    status: "Waiting",
    leadTime: "-2 days",
    startDate: "2024-12-26",
  },
  {
    id: 5,
    dueDate: "2025-01-18",
    title: "Fire Protection Layout",
    project: "Metro Bridge",
    status: "Planned",
    leadTime: "16 days",
    startDate: "2025-01-02",
  },
  {
    id: 6,
    dueDate: "2025-01-20",
    title: "Roofing Specification",
    project: "Tech Park",
    status: "Unplanned",
    leadTime: "N/A",
    startDate: "N/A",
  },
  {
    id: 7,
    dueDate: "2025-01-08",
    title: "Site Plan Review",
    project: "West Tower",
    status: "Approved",
    leadTime: "Done",
    startDate: "2024-12-28",
  },
  {
    id: 8,
    dueDate: "2025-01-06",
    title: "Foundation Calculations",
    project: "Metro Bridge",
    status: "Rejected",
    leadTime: "-1 days",
    startDate: "2024-12-30",
  },
]

const projectData = [
  { name: "West Tower", total: 24, upcoming: 12, overdue: 3, status: "Active" as SubmittalStatus },
  { name: "Metro Bridge", total: 18, upcoming: 8, overdue: 0, status: "Active" as SubmittalStatus },
  { name: "Tech Park", total: 15, upcoming: 6, overdue: 1, status: "Active" as SubmittalStatus },
]

export default function Content() {
  const [selectedStatus, setSelectedStatus] = useState<SubmittalStatus | "all">("all")
  const [selectedProject, setSelectedProject] = useState<string>("all")
  const { days: calendarDays, monthName } = useCalendarDays()

  const filteredSubmittals = submittalData.filter((item) => {
    const matchesStatus = selectedStatus === "all" || item.status === selectedStatus
    const matchesProject = selectedProject === "all" || item.project === selectedProject
    return matchesStatus && matchesProject
  })

  return (
    <div className="space-y-6">
      {/* KPI Cards Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard icon={CheckCircle2} label="Active Projects" value="12" trend="+2 since last month" />
        <KPICard icon={Clock} label="Upcoming Submittals" value="18" subtext="3 due today • 5 this week" />
        <KPICard
          icon={AlertCircle}
          label="Overdue Submittals"
          value="4"
          variant="warning"
          subtext="Requires immediate attention"
        />
        <KPICard icon={Calendar} label="In Fulfillment" value="9" subtext="Preparing docs • Ready • Sent" />
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-[#1a1a1f] rounded-lg p-4 border border-gray-200 dark:border-gray-800 flex flex-wrap items-center gap-3">
        <Select value={selectedProject} onValueChange={setSelectedProject}>
          <SelectTrigger className="w-40 h-9 text-sm">
            <SelectValue placeholder="Project" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Projects</SelectItem>
            <SelectItem value="West Tower">West Tower</SelectItem>
            <SelectItem value="Metro Bridge">Metro Bridge</SelectItem>
            <SelectItem value="Tech Park">Tech Park</SelectItem>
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

        <Select defaultValue="30">
          <SelectTrigger className="w-40 h-9 text-sm">
            <SelectValue placeholder="Date Range" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7">Next 7 days</SelectItem>
            <SelectItem value="30">Next 30 days</SelectItem>
            <SelectItem value="90">Next 90 days</SelectItem>
          </SelectContent>
        </Select>

        <div className="ml-auto">
          <Button className="bg-blue-600 hover:bg-blue-700 h-9 gap-2">
            <Plus className="w-4 h-4" />
            New Submittal
          </Button>
        </div>
      </div>

      {/* Main Content: Table and Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Submittal Table */}
        <div className="lg:col-span-2 bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 overflow-hidden">
          <div className="p-5 border-b border-gray-200 dark:border-gray-800">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">Upcoming Submittals</h2>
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
                  <th className="px-5 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">Lead Time</th>
                  <th className="px-5 py-3 text-center font-semibold text-gray-700 dark:text-gray-300">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredSubmittals.map((item) => (
                  <tr
                    key={item.id}
                    className="border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors"
                  >
                    <td className="px-5 py-3 text-gray-900 dark:text-gray-100 font-medium">{item.dueDate}</td>
                    <td className="px-5 py-3 text-gray-900 dark:text-gray-100">{item.title}</td>
                    <td className="px-5 py-3 text-gray-600 dark:text-gray-400">{item.project}</td>
                    <td className="px-5 py-3">
                      <SubmittalStatusBadge status={item.status} />
                    </td>
                    <td className="px-5 py-3 text-gray-600 dark:text-gray-400">{item.leadTime}</td>
                    <td className="px-5 py-3 text-center">
                      <button className="text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300">
                        <ChevronRight className="w-4 h-4 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Sidebar */}
        <div className="space-y-6">
          {/* Mini Calendar */}
          <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-5">
            <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-4">Submittals Calendar</h3>
            <div className="space-y-3">
              <div className="text-xs text-gray-600 dark:text-gray-400 mb-3">{monthName}</div>
              <div className="grid grid-cols-7 gap-2 text-xs">
                {["S", "M", "T", "W", "T", "F", "S"].map((day) => (
                  <div key={day} className="text-center font-semibold text-gray-500 py-1">
                    {day}
                  </div>
                ))}
                {calendarDays.map((day) => (
                  <div key={day.day} className="text-center relative">
                    <div
                      className={`p-2 rounded text-gray-600 dark:text-gray-400 ${day.submittals > 0 ? "font-semibold" : ""}`}
                    >
                      {day.day}
                    </div>
                    {day.submittals > 0 && (
                      <div
                        style={{
                          backgroundColor: getStatusColor(day.status),
                        }}
                        className="absolute bottom-0 left-1/2 transform -translate-x-1/2 w-1.5 h-1.5 rounded-full"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-800 space-y-2">
              {SUBMITTAL_STATUSES.slice(0, 4).map((status) => (
                <div key={status} className="flex items-center gap-2 text-xs">
                  <div className="w-2 h-2 rounded-full" style={{ backgroundColor: getStatusColor(status) }} />
                  <span className="text-gray-600 dark:text-gray-400">{status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Project Overview */}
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
                <th className="px-5 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">Upcoming</th>
                <th className="px-5 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">Overdue</th>
                <th className="px-5 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">Status</th>
              </tr>
            </thead>
            <tbody>
              {projectData.map((project, idx) => (
                <tr
                  key={idx}
                  className="border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors"
                >
                  <td className="px-5 py-3 text-gray-900 dark:text-gray-100 font-medium">{project.name}</td>
                  <td className="px-5 py-3 text-gray-900 dark:text-gray-100 font-semibold">{project.total}</td>
                  <td className="px-5 py-3 text-blue-600 dark:text-blue-400 font-medium">{project.upcoming}</td>
                  <td className="px-5 py-3 text-red-600 dark:text-red-400 font-medium">{project.overdue}</td>
                  <td className="px-5 py-3">
                    <Badge className="bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300">
                      {project.status}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
