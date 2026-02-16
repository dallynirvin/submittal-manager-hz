export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—"
  const d = typeof date === "string" ? new Date(date) : date
  if (isNaN(d.getTime())) return "—"

  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

export function calculateDueDate(anchorDate: string | Date, leadTimeDays: number): Date {
  const anchor = typeof anchorDate === "string" ? new Date(anchorDate) : anchorDate
  const due = new Date(anchor)
  due.setDate(due.getDate() - leadTimeDays)
  return due
}

export function calculateDaysUntilDue(dueDate: Date): number {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const due = new Date(dueDate)
  due.setHours(0, 0, 0, 0)

  return Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
}
