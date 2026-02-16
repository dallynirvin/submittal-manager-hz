"use client"

import { useState, forwardRef, useImperativeHandle } from "react"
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
import { getSignedDownloadUrl } from "@/lib/actions/documents"
import { useSubmittalDocuments } from "@/lib/hooks/use-submittal-documents"
import type { SubmittalDocument } from "@/lib/hooks/use-submittal-documents"
import { DocumentDock } from "@/components/documents/document-dock"

interface DocumentListProps {
  submittalId: string | null
  className?: string
}

export interface DocumentListRef {
  refresh: () => void
}

export const DocumentList = forwardRef<DocumentListRef, DocumentListProps>(function DocumentList(
  { submittalId, className = "" },
  ref
) {
  const {
    documents,
    isLoading,
    isRefreshing,
    error,
    statusMap,
    refresh,
    updateStatus,
    optimisticDelete,
  } = useSubmittalDocuments(submittalId)

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [documentToDelete, setDocumentToDelete] = useState<{ id: string; filename: string } | null>(null)

  const [selectedDocument, setSelectedDocument] = useState<SubmittalDocument | null>(null)
  const [dockOpen, setDockOpen] = useState(false)

  // Expose refresh function to parent via ref
  useImperativeHandle(ref, () => ({
    refresh,
  }))

  const handleDocumentClick = (doc: SubmittalDocument) => {
    setSelectedDocument(doc)
    setDockOpen(true)
  }

  const handleDockOpenChange = (open: boolean) => {
    setDockOpen(open)
    if (!open) {
      setSelectedDocument(null)
    }
  }

  const handleDownload = async (documentId: string, filename: string) => {
    updateStatus(documentId, { downloading: true, downloadError: undefined })

    try {
      const result = await getSignedDownloadUrl({ document_id: documentId })

      if (result.success && result.data) {
        // Create temporary anchor element to trigger download in same tab
        const link = document.createElement("a")
        link.href = result.data.url
        link.download = filename
        link.target = "_self"
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)

        updateStatus(documentId, { downloading: false })
      } else {
        throw new Error(result.error || "Failed to generate download URL")
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Download failed"
      updateStatus(documentId, { downloading: false, downloadError: errorMessage })
      alert(errorMessage)
    }
  }

  const handleDeleteClick = (documentId: string, filename: string) => {
    setDocumentToDelete({ id: documentId, filename })
    setDeleteDialogOpen(true)
  }

  const handleDeleteConfirm = async () => {
    if (!documentToDelete) return

    const result = await optimisticDelete(documentToDelete.id)

    if (result.success) {
      setDeleteDialogOpen(false)
      setDocumentToDelete(null)

      // Close dock if the deleted document was selected
      if (selectedDocument?.id === documentToDelete.id) {
        setDockOpen(false)
        setSelectedDocument(null)
      }

      // Notify parent to refresh if needed
      if (onRefreshRequest) {
        onRefreshRequest()
      }
    } else {
      alert(result.error || "Failed to delete document")
    }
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
        <Button variant="outline" size="sm" onClick={refresh}>
          Retry
        </Button>
      </div>
    )
  }

  if (documents.length === 0 && !isLoading && !isRefreshing) {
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
            onClick={refresh}
            disabled={isRefreshing}
            className="h-6 text-xs"
          >
            <RefreshCw className={cn("w-3 h-3 mr-1", isRefreshing && "animate-spin")} />
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </Button>
        </div>

        {/* Stable height container with scroll */}
        <div className="space-y-2 max-h-60 overflow-y-auto">
          {documents.map((doc) => {
            const status = statusMap[doc.id]
            const isDownloading = status?.downloading || false
            const isDeleting = status?.deleting || false

            return (
              <div
                key={doc.id}
                className="flex items-center justify-between p-2 rounded border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => handleDocumentClick(doc)}
                  className="flex items-center gap-2 flex-1 min-w-0 text-left focus:outline-none focus:ring-2 focus:ring-primary rounded"
                >
                  <FileText className="w-4 h-4 text-gray-400 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate hover:underline">
                      {doc.original_filename}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {(doc.size_bytes / 1024).toFixed(0)} KB
                    </p>
                  </div>
                </button>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDownload(doc.id, doc.original_filename)}
                    disabled={isDownloading || isDeleting}
                    className="h-7 px-2"
                  >
                    <Download className="w-4 h-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDeleteClick(doc.id, doc.original_filename)}
                    disabled={isDownloading || isDeleting}
                    className="h-7 px-2 text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:text-red-300 dark:hover:bg-red-950/20"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Delete confirmation dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Document</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{documentToDelete?.filename}"? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel asChild disabled={statusMap[documentToDelete?.id || ""]?.deleting}>
              <button type="button">Cancel</button>
            </AlertDialogCancel>
            <AlertDialogAction asChild disabled={statusMap[documentToDelete?.id || ""]?.deleting}>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                className="bg-red-600 hover:bg-red-700 focus:ring-red-600"
              >
                {statusMap[documentToDelete?.id || ""]?.deleting ? "Deleting..." : "Delete"}
              </button>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Document preview dock */}
      <DocumentDock
        document={selectedDocument}
        open={dockOpen}
        onOpenChange={handleDockOpenChange}
        onDownload={handleDownload}
        onDelete={handleDeleteClick}
        isDownloading={statusMap[selectedDocument?.id || ""]?.downloading}
        isDeleting={statusMap[selectedDocument?.id || ""]?.deleting}
      />
    </>
  )
})

function cn(...classes: (string | boolean | undefined)[]) {
  return classes.filter(Boolean).join(" ")
}
