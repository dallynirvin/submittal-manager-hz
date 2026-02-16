import { Badge } from "@/components/ui/badge"
import { type SubmittalStatus, getStatusConfig } from "@/lib/types/submittal"
import { AlertCircle, Calendar, Clock, Zap, Send, CheckCircle2, XCircle } from "lucide-react"

const iconMap = {
  AlertCircle,
  Calendar,
  Clock,
  Zap,
  Send,
  CheckCircle2,
  XCircle,
}

interface SubmittalStatusBadgeProps {
  status: SubmittalStatus
  variant?: "badge" | "full"
}

export function SubmittalStatusBadge({ status, variant = "badge" }: SubmittalStatusBadgeProps) {
  const config = getStatusConfig(status)
  const Icon = iconMap[config.icon as keyof typeof iconMap]

  if (variant === "full") {
    return (
      <div className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg ${config.bg}`}>
        <Icon className="w-4 h-4" />
        <span className="text-sm font-medium">{status}</span>
      </div>
    )
  }

  return <Badge className={config.bg}>{status}</Badge>
}

export default SubmittalStatusBadge
