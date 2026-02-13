"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { AlertCircle, CheckCircle, Loader2, Trash2 } from "lucide-react"
import { cleanupSubmittalStorage } from "@/lib/actions/cleanup"

/**
 * Storage Cleanup UI
 * Allows authenticated users to clean up orphaned storage objects for their submittals
 */
export function StorageCleanup() {
  const [submittalId, setSubmittalId] = useState("")
  const [isProcessing, setIsProcessing] = useState(false)
  const [result, setResult] = useState<{
    success: boolean
    message: string
    objectsDeleted?: number
    objectsRemaining?: number
  } | null>(null)

  const handleCleanup = async () => {
    if (!submittalId.trim()) {
      setResult({
        success: false,
        message: "Please enter a submittal ID",
      })
      return
    }

    setIsProcessing(true)
    setResult(null)

    try {
      const cleanupResult = await cleanupSubmittalStorage({
        submittalId: submittalId.trim(),
      })

      setResult(cleanupResult)

      // Clear input on success
      if (cleanupResult.success && cleanupResult.objectsDeleted === 0) {
        setTimeout(() => {
          setSubmittalId("")
          setResult(null)
        }, 3000)
      }
    } catch (error) {
      setResult({
        success: false,
        message: error instanceof Error ? error.message : "Unexpected error",
      })
    } finally {
      setIsProcessing(false)
    }
  }

  return (
    <div className="space-y-4 p-6 bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800">
      <div>
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
          Storage Cleanup (Dev Tool)
        </h3>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Remove orphaned storage objects that don't have corresponding database entries.
          This tool is safe and only affects submittals in your organization.
        </p>
      </div>

      <div className="space-y-3">
        <div>
          <Label htmlFor="submittal-id">Submittal ID</Label>
          <Input
            id="submittal-id"
            type="text"
            placeholder="e.g., 550e8400-e29b-41d4-a716-446655440000"
            value={submittalId}
            onChange={(e) => setSubmittalId(e.target.value)}
            disabled={isProcessing}
          />
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Enter the UUID of the submittal to clean up
          </p>
        </div>

        <Button
          onClick={handleCleanup}
          disabled={isProcessing || !submittalId.trim()}
          className="w-full"
        >
          {isProcessing ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Cleaning up...
            </>
          ) : (
            <>
              <Trash2 className="w-4 h-4 mr-2" />
              Clean Up Storage
            </>
          )}
        </Button>
      </div>

      {result && (
        <div
          className={`p-4 rounded-lg border ${
            result.success
              ? "bg-green-50 dark:bg-green-950/20 border-green-200 dark:border-green-800"
              : "bg-red-50 dark:bg-red-950/20 border-red-200 dark:border-red-800"
          }`}
        >
          <div className="flex items-start gap-3">
            {result.success ? (
              <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-400 flex-shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
            )}
            <div className="flex-1">
              <p
                className={`text-sm font-medium ${
                  result.success
                    ? "text-green-900 dark:text-green-100"
                    : "text-red-900 dark:text-red-100"
                }`}
              >
                {result.message}
              </p>
              {result.objectsDeleted !== undefined && (
                <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                  Deleted: {result.objectsDeleted} objects
                  {result.objectsRemaining !== undefined &&
                    ` • Remaining: ${result.objectsRemaining} objects`}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 rounded-lg p-3">
        <p className="text-xs text-blue-900 dark:text-blue-100 font-medium mb-1">
          Safety features:
        </p>
        <ul className="text-xs text-blue-800 dark:text-blue-200 space-y-0.5 list-disc list-inside">
          <li>Only affects your organization's submittals</li>
          <li>Deletes in batches with delays to avoid rate limiting</li>
          <li>Safe to re-run if rate limited (progress is preserved)</li>
          <li>Only removes objects not referenced in the database</li>
        </ul>
      </div>
    </div>
  )
}
