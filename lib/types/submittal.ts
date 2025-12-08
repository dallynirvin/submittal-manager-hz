export type SubmittalStatus =
  | "Unplanned"
  | "Planned"
  | "Upcoming"
  | "Active"
  | "Waiting"
  | "Pending"
  | "Approved"
  | "Rejected"

export interface Submittal {
  id: number
  dueDate: string
  title: string
  project: string
  status: SubmittalStatus
  leadTime: string
  startDate: string
}

export const SUBMITTAL_STATUSES: SubmittalStatus[] = [
  "Unplanned",
  "Planned",
  "Upcoming",
  "Active",
  "Waiting",
  "Pending",
  "Approved",
  "Rejected",
]

export const getStatusConfig = (status: SubmittalStatus) => {
  const config: Record<SubmittalStatus, { bg: string; icon: string; description: string }> = {
    Unplanned: {
      bg: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300",
      icon: "AlertCircle",
      description: "Timeline not planned yet",
    },
    Planned: {
      bg: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
      icon: "Calendar",
      description: "Due date and lead time set",
    },
    Upcoming: {
      bg: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
      icon: "Clock",
      description: "Entering prep window",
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
      bg: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
      icon: "XCircle",
      description: "Rejected, needs revision",
    },
  }
  return config[status]
}

// For calendar visualization
export const getStatusColor = (status: SubmittalStatus): string => {
  const colors: Record<SubmittalStatus, string> = {
    Unplanned: "#eab308",
    Planned: "#9ca3af",
    Upcoming: "#3b82f6",
    Active: "#a855f7",
    Waiting: "#f59e0b",
    Pending: "#06b6d4",
    Approved: "#10b981",
    Rejected: "#ef4444",
  }
  return colors[status]
}
