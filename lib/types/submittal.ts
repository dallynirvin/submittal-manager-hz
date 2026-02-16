export type SubmittalStatus =
  | "Unplanned"
  | "Planned"
  | "Active"
  | "Waiting"
  | "Pending"
  | "Approved"
  | "Rejected"
  | "Overdue"

export interface Submittal {
  id: string
  due_date: string
  title: string
  project: string
  project_id?: string // Added optional project_id for foreign key relationship
  organization_id?: string // Added organization_id for direct filtering
  status: SubmittalStatus
  lead_time: number
  anchor_date: string
  created_at?: string
}

export interface Project {
  id: string
  name: string
  total: number
  overdue: number
  status: string
  organization_id: string // Added organization_id
  created_at?: string
  start_date?: string | null
  end_date?: string | null
  archived?: boolean
  storage_folder_id?: string | null
  storage_folder_path?: string | null
  client_name?: string | null
  client_reference?: string | null
  location?: string | null
  timezone?: string | null
  created_by_user_id?: string | null
  updated_at?: string
}

export interface Organization {
  id: string
  name: string
  created_at?: string
}

export interface UserProfile {
  id: string
  organization_id: string
  email?: string
  created_at?: string
  first_name?: string
  last_name?: string
  phone_number?: string
  role?: "Admin" | "Manager" | "Member" | "Viewer"
  job_title?: string
  department?: string
  timezone?: string
  avatar_url?: string
  updated_at?: string
}

export const SUBMITTAL_STATUSES: SubmittalStatus[] = [
  "Unplanned",
  "Planned", // Added Planned status to the array
  "Active",
  "Waiting",
  "Pending",
  "Approved",
  "Rejected",
  "Overdue",
]

export const getStatusConfig = (status: SubmittalStatus) => {
  const config: Record<SubmittalStatus, { bg: string; icon: string; description: string }> = {
    Unplanned: {
      bg: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300",
      icon: "AlertCircle",
      description: "Timeline not planned yet",
    },
    Planned: {
      bg: "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300",
      icon: "CalendarCheck",
      description: "Scheduled and ready to begin",
    },
    Active: {
      bg: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300",
      icon: "Zap",
      description: "Currently being worked on",
    },
    Waiting: {
      bg: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
      icon: "Clock",
      description: "Blocked waiting for third party",
    },
    Pending: {
      bg: "bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-300",
      icon: "Send",
      description: "Awaiting review and approval",
    },
    Approved: {
      bg: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
      icon: "CheckCircle2",
      description: "Accepted and approved",
    },
    Rejected: {
      bg: "bg-red-200 text-red-800 dark:bg-red-950/50 dark:text-red-400",
      icon: "XCircle",
      description: "Rejected, needs revision",
    },
    Overdue: {
      bg: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300",
      icon: "AlertTriangle",
      description: "Past due date, requires immediate attention",
    },
  }
  return config[status]
}

export const getStatusColor = (status: SubmittalStatus): string => {
  const colors: Record<SubmittalStatus, string> = {
    Unplanned: "#eab308",
    Planned: "#6366f1",
    Active: "#a855f7",
    Waiting: "#f59e0b",
    Pending: "#06b6d4",
    Approved: "#10b981",
    Rejected: "#dc2626",
    Overdue: "#f97316",
  }
  return colors[status]
}
