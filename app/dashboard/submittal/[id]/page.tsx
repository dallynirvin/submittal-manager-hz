"use client"

import { useState, useEffect } from "react"
import { ChevronLeft, AlertCircle } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SubmittalStatusBadge } from "@/components/ui/submittal-status-badge"
import { type SubmittalStatus, SUBMITTAL_STATUSES, getStatusConfig, type Submittal } from "@/lib/types/submittal"
import { createBrowserClient } from "@/lib/supabase/client"

type SubmittalDetail = Submittal & { description: string; notes: string }

export default function SubmittalDetailPage({ params }: { params: { id: string } }) {
  const [submittal, setSubmittal] = useState<Submittal | null>(null)
  const [status, setStatus] = useState<SubmittalStatus>("Active") // Changed default status from "Upcoming" to "Active"
  const [isSaving, setIsSaving] = useState(false)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const fetchSubmittal = async () => {
      const supabase = createBrowserClient()
      const { data, error } = await supabase.from("submittals").select("*").eq("id", params.id).single()

      if (error) {
        console.error("Error fetching submittal:", error)
        setIsLoading(false)
        return
      }

      if (data) {
        setSubmittal(data)
        setStatus(data.status)
      }
      setIsLoading(false)
    }

    fetchSubmittal()
  }, [params.id])

  const handleStatusChange = async (newStatus: SubmittalStatus) => {
    if (!submittal) return

    setIsSaving(true)
    const supabase = createBrowserClient()

    const { error } = await supabase.from("submittals").update({ status: newStatus }).eq("id", params.id)

    if (error) {
      console.error("Error updating status:", error)
    } else {
      setStatus(newStatus)
      setSubmittal({ ...submittal, status: newStatus })
    }

    setIsSaving(false)
  }

  const statusConfig = getStatusConfig(status)
  const isUnplanned = status === "Unplanned"
  const isWaitingExternal = status === "Waiting"

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
        <div className="text-gray-600 dark:text-gray-400">Loading submittal...</div>
      </div>
    )
  }

  if (!submittal) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Submittal Not Found</h1>
          <p className="text-gray-600 dark:text-gray-400 mb-4">The submittal you're looking for doesn't exist.</p>
          <Link href="/dashboard">
            <Button>Return to Dashboard</Button>
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Header */}
      <div className="bg-white dark:bg-[#1a1a1f] border-b border-gray-200 dark:border-gray-800 sticky top-0 z-10">
        <div className="px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link href="/dashboard">
              <Button variant="ghost" size="sm" className="gap-2">
                <ChevronLeft className="w-4 h-4" />
                Back
              </Button>
            </Link>
            <div>
              <div className="flex items-center gap-3 mb-2">
                <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{submittal.title}</h1>
                <SubmittalStatusBadge status={status} variant="full" />
              </div>
              <p className="text-sm text-gray-600 dark:text-gray-400">Project: {submittal.project}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-4xl mx-auto px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Info */}
          <div className="lg:col-span-2 space-y-6">
            {/* Status Section */}
            <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Status Management</h2>

              {isUnplanned && (
                <div className="mb-4 p-4 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-900/30 rounded-lg flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-yellow-600 dark:text-yellow-500 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium text-yellow-900 dark:text-yellow-200">This submittal is unplanned</p>
                    <p className="text-sm text-yellow-800 dark:text-yellow-300 mt-1">
                      Please set a due date and lead time to move this submittal out of the unplanned state.
                    </p>
                  </div>
                </div>
              )}

              {isWaitingExternal && (
                <div className="mb-4 p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900/30 rounded-lg">
                  <p className="text-sm text-amber-900 dark:text-amber-200">
                    This submittal is currently blocked while waiting for external input. You cannot proceed until the
                    external party provides the necessary information.
                  </p>
                </div>
              )}

              <div className="space-y-3">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Current Status</label>
                <Select value={status} onValueChange={handleStatusChange} disabled={isSaving}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SUBMITTAL_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        <div className="flex items-center gap-2">
                          <span>{s}</span>
                          <span className="text-xs text-gray-500">- {getStatusConfig(s).description}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">{statusConfig.description}</p>
              </div>
            </div>

            {/* Details Section */}
            <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Details</h2>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">Due Date</label>
                  <p className="text-lg font-semibold text-gray-900 dark:text-white mt-1">{submittal.due_date}</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">Lead Time</label>
                  <p className="text-lg font-semibold text-gray-900 dark:text-white mt-1">{submittal.lead_time} days</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">
                    Anchor Date
                  </label>
                  <p className="text-lg font-semibold text-gray-900 dark:text-white mt-1">{submittal.anchor_date}</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">Project</label>
                  <p className="text-lg font-semibold text-gray-900 dark:text-white mt-1">{submittal.project}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Status Info Card */}
            <div className={`rounded-lg border p-6 ${statusConfig.bg}`}>
              <p className="text-sm font-medium mb-2">Current Status</p>
              <p className="text-xl font-bold">{status}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
