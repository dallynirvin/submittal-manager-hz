"use client"

import { useState, useEffect, useRef } from "react"
import { FileText, Download, Trash2, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { listSubmittalDocuments, getSignedDownloadUrl, deleteDocument } from "@/lib/actions/documents"

interface DocumentListProps {
  submittalId: string | null
  className?: string
  refreshKey?: number
}

export function DocumentList({ submittalId, className = "", refreshKey = 0 }: DocumentListProps) {
  const [documents, setDocuments] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [documentToDelete, setDocumentToDelete] = useState<{ id: string; filename: string } | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  
  // Keep stale data visible during loading
  const lastSuccessfulDataRef = useRef<any[]>([])
  const lastFetchKeyRef = useRef(0)

  // Fetch on mount when submittalId is available, and on explicit refresh
  useEffect(() => {
    if (!submittalId) {
      setDocuments([])
      lastSuccessfulDataRef.current = []
      lastFetchKeyRef.current = 0
      return
    }

    // Fetch on mount (initial refreshKey === 0) OR when refreshKey changes (explicit refresh)
    const shouldFetch =
      lastFetchKeyRef.current === 0 || // Initial mount
      refreshKey !== lastFetchKeyRef.current // Explicit refresh

    if (!shouldFetch) {
      return
    }

    lastFetchKeyRef.current = refreshKey

    const fetchDocuments = async () => {
      setIsLoading(true)
      setError(null)

      const result = await listSubmittalDocuments(submittalId)

      if (result.success && result.data) {
        setDocuments(result.data)
        lastSuccessfulDataRef.current = result.data
      } else {
        setError(result.error || "Failed to load documents")
        // Keep showing last successful data on error
        if (lastSuccessfulDataRef.current.length > 0) {
          setDocuments(lastSuccessfulDataRef.current)
        }
      }

      setIsLoading(false)
    }

    fetchDocuments()
  }, [submittalId, refreshKey])

  const handleRefresh = async () => {
    if (!submittalId || isLoading) return

    setIsLoading(true)
    setError(null)

    const result = await listSubmittalDocuments(submittalId)

    if (result.success && result.data) {
      setDocuments(result.data)
      lastSuccessfulDataRef.current = result.data
    } else {
      setError(result.error || "Failed to load documents")
    }

    setIsLoading(false)
  }

  const handleDownload = async (documentId: string, filename: string) => {
    const result = await getSignedDownloadUrl({ document_id: documentId })

    if (result.success && result.data) {
      // Create temporary anchor element to trigger download in same tab
      const link = document.createElement("a")
      link.href = result.data.url
      link.download = filename // Triggers download instead of navigation
      link.target = "_self"
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
    } else {
      alert(result.error || "Failed to generate download URL")
    }
  }

  const handleDeleteClick = (documentId: string, filename: string) => {
    setDocumentToDelete({ id: documentId, filename })
    setDeleteDialogOpen(true)
  }

  const handleDeleteConfirm = async () => {
    if (!documentToDelete) return

    setIsDeleting(true)
    const result = await deleteDocument(documentToDelete.id)

    if (result.success) {
      // Optimistically remove from local state
      setDocuments((prev) => prev.filter((doc) => doc.id !== documentToDelete.id))
      lastSuccessfulDataRef.current = lastSuccessfulDataRef.current.filter(
        (doc) => doc.id !== documentToDelete.id
      )
      setDeleteDialogOpen(false)
      setDocumentToDelete(null)
    } else {
      alert(result.error || "Failed to delete document")
    }

    setIsDeleting(false)
  }

  if (!submittalId) {
    return (
      <div className={`text-sm text-gray-500 dark:text-gray-400 ${className}`}>
        No submittal selected
      </div>
    )
  }

  if (error && documents.length === 0) {
    return (
      <div className={`space-y-2 ${className}`}>
        <div className="text-sm text-red-600 dark:text-red-400">{error}</div>
        <Button variant="outline" size="sm" onClick={handleRefresh}>
          Retry
        </Button>
      </div>
    )
  }

  if (documents.length === 0 && !isLoading) {
    return (
      <div className={`text-sm text-gray-500 dark:text-gray-400 ${className}`}>
        No documents attached
      </div>
    )
  }

  return (
    <>
      <div className={`space-y-2 ${className}`}>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {documents.length} {documents.length === 1 ? "document" : "documents"}
          </p>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleRefresh}
            disabled={isLoading}
            className="h-6 text-xs"
          >
            <RefreshCw className={cn("w-3 h-3 mr-1", isLoading && "animate-spin")} />
            Refresh
          </Button>
        </div>

        {/* Stable height container with scroll */}
        <div className="space-y-2 max-h-60 overflow-y-auto">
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
              <div className="flex items-center gap-1 flex-shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleDownload(doc.id, doc.original_filename)}
                  className="h-7 px-2"
                >
                  <Download className="w-4 h-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleDeleteClick(doc.id, doc.original_filename)}
                  className="h-7 px-2 text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:text-red-300 dark:hover:bg-red-950/20"
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Document</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{documentToDelete?.filename}"? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel asChild disabled={isDeleting}>
              <button type="button">Cancel</button>
            </AlertDialogCancel>
            <AlertDialogAction asChild disabled={isDeleting}>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                className="bg-red-600 hover:bg-red-700 focus:ring-red-600"
              >
                {isDeleting ? "Deleting..." : "Delete"}
              </button>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function cn(...classes: (string | boolean | undefined)[]) {
  return classes.filter(Boolean).join(" ")
}
