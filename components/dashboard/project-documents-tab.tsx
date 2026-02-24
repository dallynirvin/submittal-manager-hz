"use client"

import { useState } from "react"
import { FileText, Download, Trash2, RefreshCw, FolderOpen } from "lucide-react"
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
import { useProjectDocuments } from "@/lib/hooks/use-project-documents"
import type { ProjectDocument } from "@/lib/hooks/use-project-documents"
import { DocumentDock } from "@/components/documents/document-dock"
import { UploadQueue } from "@/components/dashboard/upload-queue"

interface ProjectDocumentsTabProps {
  projectId: string
}

export function ProjectDocumentsTab({ projectId }: ProjectDocumentsTabProps) {
  const { documents, isLoading, isRefreshing, error, statusMap, refresh, updateStatus, optimisticDelete } =
    useProjectDocuments(projectId)

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [documentToDelete, setDocumentToDelete] = useState<{ id: string; filename: string } | null>(null)
  const [selectedDocument, setSelectedDocument] = useState<ProjectDocument | null>(null)
  const [dockOpen, setDockOpen] = useState(false)

  const handleDocumentClick = (doc: ProjectDocument) => {
    setSelectedDocument(doc)
    setDockOpen(true)
  }

  const handleDockOpenChange = (open: boolean) => {
    setDockOpen(open)
    if (!open) setSelectedDocument(null)
  }

  const handleDownload = async (documentId: string, filename: string) => {
    updateStatus(documentId, { downloading: true, downloadError: undefined })
    try {
      const result = await getSignedDownloadUrl({ document_id: documentId })
      if (result.success && result.data) {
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
      if (selectedDocument?.id === documentToDelete.id) {
        setDockOpen(false)
        setSelectedDocument(null)
      }
    } else {
      alert(result.error || "Failed to delete document")
    }
  }

  return (
    <>
      <div className="space-y-6">
        {/* Upload section */}
        <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
          <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Upload Documents</h3>
          <UploadQueue
            context="bulk"
            projectId={projectId}
            onBatchComplete={refresh}
          />
        </div>

        {/* Document list section */}
        <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-800">
            <div>
              <h3 className="text-base font-semibold text-gray-900 dark:text-white">Project Documents</h3>
              {!isLoading && (
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  {documents.length} {documents.length === 1 ? "document" : "documents"}
                </p>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={refresh}
              disabled={isRefreshing || isLoading}
              className="gap-2 bg-transparent"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </div>

          {isLoading && (
            <div className="px-6 py-10 text-center text-gray-500 dark:text-gray-400 text-sm">
              Loading documents...
            </div>
          )}

          {error && !isLoading && documents.length === 0 && (
            <div className="px-6 py-8 text-center space-y-3">
              <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
              <Button variant="outline" size="sm" onClick={refresh}>
                Retry
              </Button>
            </div>
          )}

          {!isLoading && !error && documents.length === 0 && (
            <div className="px-6 py-12 text-center">
              <FolderOpen className="w-10 h-10 mx-auto mb-3 text-gray-300 dark:text-gray-600" />
              <p className="text-sm text-gray-500 dark:text-gray-400">
                No documents yet. Upload files above to get started.
              </p>
            </div>
          )}

          {documents.length > 0 && (
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {documents.map((doc) => {
                const status = statusMap[doc.id]
                const isDownloading = status?.downloading || false
                const isDeleting = status?.deleting || false

                return (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between px-6 py-3 hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => handleDocumentClick(doc)}
                      className="flex items-center gap-3 flex-1 min-w-0 text-left focus:outline-none focus:ring-2 focus:ring-primary rounded"
                    >
                      <FileText className="w-4 h-4 text-gray-400 flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate hover:underline">
                          {doc.original_filename}
                        </p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                          {(doc.size_bytes / 1024).toFixed(0)} KB &middot;{" "}
                          {new Date(doc.created_at).toLocaleDateString()}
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
                        className="h-8 px-2"
                        aria-label={`Download ${doc.original_filename}`}
                      >
                        <Download className="w-4 h-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteClick(doc.id, doc.original_filename)}
                        disabled={isDownloading || isDeleting}
                        className="h-8 px-2 text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:text-red-300 dark:hover:bg-red-950/20"
                        aria-label={`Delete ${doc.original_filename}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Delete confirmation */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Document</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete &ldquo;{documentToDelete?.filename}&rdquo;? This action cannot be
              undone.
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
}
