"use client"

import { useState, useEffect, useCallback } from "react"
import { FileText, Search, Paperclip, Check, Loader2, AlertCircle } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { listProjectDocuments, linkDocumentToSubmittal } from "@/lib/actions/documents"

interface ProjectDocument {
  id: string
  original_filename: string
  mime_type: string
  size_bytes: number
  created_at: string
}

interface AttachExistingDocumentsProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectId: string
  /**
   * IDs already attached to this submittal (to show as already-attached).
   * In create-mode this is the pendingDocumentIds set.
   */
  alreadyAttachedIds: Set<string>
  /**
   * If a submittalId is provided (edit mode), documents are linked immediately.
   * If absent (create mode), onAttach receives the documentId to store as pending.
   */
  submittalId?: string
  onAttach: (documentId: string) => void
  /** Called once after a batch of attachments completes (for list refresh). */
  onBatchComplete?: () => void
}

export function AttachExistingDocuments({
  open,
  onOpenChange,
  projectId,
  alreadyAttachedIds,
  submittalId,
  onAttach,
  onBatchComplete,
}: AttachExistingDocumentsProps) {
  const [documents, setDocuments] = useState<ProjectDocument[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  // Per-document attaching state
  const [attachingIds, setAttachingIds] = useState<Set<string>>(new Set())
  const [attachedThisSession, setAttachedThisSession] = useState<Set<string>>(new Set())
  const [anyAttached, setAnyAttached] = useState(false)

  const loadDocuments = useCallback(async () => {
    if (!projectId) return
    setIsLoading(true)
    setLoadError(null)
    try {
      const result = await listProjectDocuments(projectId)
      if (result.success) {
        setDocuments((result.data as ProjectDocument[]) ?? [])
      } else {
        setLoadError(result.error ?? "Failed to load project documents")
      }
    } finally {
      setIsLoading(false)
    }
  }, [projectId])

  // Load on open
  useEffect(() => {
    if (open) {
      setSearch("")
      setAttachedThisSession(new Set())
      setAnyAttached(false)
      loadDocuments()
    }
  }, [open, loadDocuments])

  const filteredDocuments = documents.filter((doc) =>
    doc.original_filename.toLowerCase().includes(search.toLowerCase())
  )

  const handleAttach = async (documentId: string) => {
    if (attachingIds.has(documentId)) return

    setAttachingIds((prev) => new Set(prev).add(documentId))
    try {
      if (submittalId) {
        // Edit mode: link immediately
        await linkDocumentToSubmittal({ documentId, submittalId })
      }
      // In both modes, notify the parent to record the documentId
      onAttach(documentId)
      setAttachedThisSession((prev) => new Set(prev).add(documentId))
      setAnyAttached(true)
    } finally {
      setAttachingIds((prev) => {
        const next = new Set(prev)
        next.delete(documentId)
        return next
      })
    }
  }

  const handleClose = () => {
    // Fire one batch-complete when closing if anything was attached
    if (anyAttached) {
      onBatchComplete?.()
    }
    onOpenChange(false)
  }

  const isAttached = (id: string) => alreadyAttachedIds.has(id) || attachedThisSession.has(id)

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Attach Existing Documents</DialogTitle>
          <DialogDescription>
            Select project documents to attach to this submittal.
          </DialogDescription>
        </DialogHeader>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-gray-400" />
          <Input
            placeholder="Search documents..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>

        {/* Document list */}
        <div className="min-h-[200px] max-h-[340px] overflow-y-auto space-y-1 -mx-1 px-1">
          {isLoading && (
            <div className="flex items-center justify-center py-10 gap-2 text-sm text-gray-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading project documents...
            </div>
          )}

          {!isLoading && loadError && (
            <div className="flex items-center gap-2 py-6 text-sm text-red-600 dark:text-red-400">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              {loadError}
              <Button variant="ghost" size="sm" onClick={loadDocuments} className="ml-auto h-7 text-xs">
                Retry
              </Button>
            </div>
          )}

          {!isLoading && !loadError && filteredDocuments.length === 0 && (
            <div className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
              {documents.length === 0
                ? "No documents uploaded to this project yet."
                : "No documents match your search."}
            </div>
          )}

          {!isLoading &&
            !loadError &&
            filteredDocuments.map((doc) => {
              const attached = isAttached(doc.id)
              const attaching = attachingIds.has(doc.id)

              return (
                <div
                  key={doc.id}
                  className="flex items-center gap-3 p-2 rounded-md border border-transparent hover:border-gray-200 dark:hover:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors"
                >
                  <FileText className="w-4 h-4 text-gray-400 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                      {doc.original_filename}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {(doc.size_bytes / 1024).toFixed(0)} KB
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant={attached ? "secondary" : "outline"}
                    size="sm"
                    className="h-7 px-2 flex-shrink-0 gap-1"
                    disabled={attached || attaching}
                    onClick={() => handleAttach(doc.id)}
                  >
                    {attaching ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : attached ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span className="text-xs">Attached</span>
                      </>
                    ) : (
                      <>
                        <Paperclip className="w-3 h-3" />
                        <span className="text-xs">Attach</span>
                      </>
                    )}
                  </Button>
                </div>
              )
            })}
        </div>

        <div className="flex justify-end pt-2 border-t border-gray-100 dark:border-gray-800">
          <Button type="button" variant="outline" size="sm" onClick={handleClose}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
