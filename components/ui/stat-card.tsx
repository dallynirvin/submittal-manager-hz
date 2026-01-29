"use client"
import { cn } from "@/lib/utils"
import type { LucideIcon } from "lucide-react"

interface StatCardProps {
  icon?: LucideIcon
  label: string
  value: string | number
  trend?: string
  subtext?: string
  variant?: "default" | "warning"
  isLoading?: boolean
  className?: string
}

export function StatCard({
  icon: Icon,
  label,
  value,
  trend,
  subtext,
  variant = "default",
  isLoading = false,
  className,
}: StatCardProps) {
  const variants: Record<string, string> = {
    default: "bg-white dark:bg-[#1a1a1f] border-blue-200 dark:border-blue-900/30",
    warning: "bg-white dark:bg-[#1a1a1f] border-red-200 dark:border-red-900/30",
  }

  return (
    <div
      className={cn(
        "rounded-lg p-5 border flex items-center gap-4 transition-opacity",
        variants[variant],
        isLoading ? "opacity-50" : "",
        className,
      )}
    >
      {Icon && (
        <div className="p-3 bg-blue-50 dark:bg-blue-950/20 rounded-lg">
          <Icon className="w-6 h-6 text-blue-600 dark:text-blue-400" />
        </div>
      )}
      <div className="flex-1">
        <p className="text-sm text-gray-600 dark:text-gray-400">{label}</p>
        <p className="text-3xl font-bold text-gray-900 dark:text-white mt-1">{isLoading ? "..." : value}</p>
        {subtext && <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">{subtext}</p>}
        {trend && <p className="text-xs text-green-600 dark:text-green-400 mt-1">{trend}</p>}
      </div>
    </div>
  )
}
