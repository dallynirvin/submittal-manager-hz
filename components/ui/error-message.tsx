"use client"

import { AlertCircle } from "lucide-react"
import { Button } from "./button"

interface ErrorMessageProps {
  title?: string
  message: string
  onRetry?: () => void
  className?: string
}

export function ErrorMessage({ title = "Error", message, onRetry, className = "" }: ErrorMessageProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-4 p-6 bg-red-50 dark:bg-red-950/20 rounded-lg border border-red-200 dark:border-red-900 ${className}`}
    >
      <AlertCircle className="w-12 h-12 text-red-600 dark:text-red-400" />
      <div className="text-center">
        <h3 className="text-lg font-semibold text-red-900 dark:text-red-100 mb-1">{title}</h3>
        <p className="text-sm text-red-700 dark:text-red-300">{message}</p>
      </div>
      {onRetry && (
        <Button onClick={onRetry} variant="outline" className="border-red-300 dark:border-red-800 bg-transparent">
          Try Again
        </Button>
      )}
    </div>
  )
}
