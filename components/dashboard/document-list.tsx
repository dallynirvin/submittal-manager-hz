"use client"

import { useState, useEffect } from "react"
import { FileText, Download } from "lucide-react"
import { Button } from "@/components/ui/button"
import { listSubmittalDocuments, getSignedDownloadUrl } from "@/lib/actions/documents"

interface DocumentListProps {
  submittalId: string | null
  className?: string
}

export function DocumentList({ submittalId, className = "" }: DocumentListProps) {
  const [documents, setDocuments] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!submittalId) {
      setDocuments([])
      setIsLoading(false)
      return
    }

    const fetchDocuments = async () => {
      setIsLoading(true)
      setError(null)

      const result = await listSubmittalDocuments(submittalId)

      if (result.success && result.data) {
        setDocuments(result.data)
      } else {
        setError(result.error || "Failed to load documents")
      }

      setIsLoading(false)
    }

    fetchDocuments()
  }, [submittalId])

  const handleDownload = async (documentId: string, filename: string) => {
    const result = await getSignedDownloadUrl({ document_id: documentId })

    if (result.success && result.data) {
      // Open download in new window
      window.open(result.data.url, "_blank")
    } else {
      alert(result.error || "Failed to generate download URL")
    }
  }

  if (!submittalId) {
    return (
      <div className={`text-sm text-gray-500 dark:text-gray-400 ${className}`}>
        No submittal selected
      </div>
    )
  }

  if (isLoading) {
    return (
      <div className={`text-sm text-gray-500 dark:text-gray-400 ${className}`}>
        Loading documents...
      </div>
    )
  }

  if (error) {
    return (
      <div className={`text-sm text-red-600 dark:text-red-400 ${className}`}>
        {error}
      </div>
    )
  }

  if (documents.length === 0) {
    return (
      <div className={`text-sm text-gray-500 dark:text-gray-400 ${className}`}>
        No documents attached
      </div>
    )
  }

  return (
    <div className={`space-y-2 ${className}`}>
      {documents.map((doc) => (
        <div
          key={doc.id}
          className="flex items-center justify-between p-2 rounded border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
        >
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <FileText className="w-4 h-4 text-gray-400 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                {doc.original_filename}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {(doc.size_bytes / 1024).toFixed(0)} KB
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => handleDownload(doc.id, doc.original_filename)}
            className="flex-shrink-0"
          >
            <Download className="w-4 h-4" />
          </Button>
        </div>
      ))}
    </div>
  )
}
