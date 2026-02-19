"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { Download, Trash2, X, FileText, Loader2, AlertCircle, GripVertical } from "lucide-react"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { getSignedDownloadUrl, getSignedPreviewUrl, getSignedOpenUrl } from "@/lib/actions/documents"
import { getPreviewText } from "@/lib/actions/documents-preview"
import type { SubmittalDocument } from "@/lib/hooks/use-submittal-documents"

const STORAGE_KEY = "document-dock-width"
const DEFAULT_WIDTH = 600
const MIN_WIDTH = 320
const MAX_WIDTH_VW = 70

interface DocumentDockProps {
  document: SubmittalDocument | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onDownload: (documentId: string, filename: string) => void
  onDelete: (documentId: string, filename: string) => void
  isDownloading?: boolean
  isDeleting?: boolean
}

export function DocumentDock({
  document,
  open,
  onOpenChange,
  onDownload,
  onDelete,
  isDownloading = false,
  isDeleting = false,
}: DocumentDockProps) {
  const [previewState, setPreviewState] = useState<{
    loading: boolean
    error: string | null
    signedUrl: string | null
    openUrl: string | null
    text: string | null
    isTruncated: boolean
  }>({
    loading: false,
    error: null,
    signedUrl: null,
    openUrl: null,
    text: null,
    isTruncated: false,
  })

  const urlCacheRef = useRef<{ url: string; expiresAt: number } | null>(null)
  const [dockWidth, setDockWidth] = useState<number>(DEFAULT_WIDTH)
  const resizeHandleRef = useRef<HTMLDivElement>(null)
  const isResizingRef = useRef(false)
  const startWidthRef = useRef(0)

  // Load width from localStorage on mount (SSR safe)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const parsed = parseInt(saved, 10)
        if (!isNaN(parsed) && parsed >= MIN_WIDTH) {
          setDockWidth(parsed)
        }
      }
    }
  }, [])

  // Handle pointer events for robust resizing
  // Listeners are attached on pointerdown and detached on pointerup/pointercancel
  useEffect(() => {
    if (typeof window === "undefined") return

    const handlePointerMove = (e: PointerEvent) => {
      if (!isResizingRef.current) return

      // Use stable formula: newWidth = clamp(window.innerWidth - e.clientX, MIN_WIDTH, MAX_WIDTH)
      const maxWidth = window.innerWidth * (MAX_WIDTH_VW / 100)
      const newWidth = Math.max(MIN_WIDTH, Math.min(maxWidth, window.innerWidth - e.clientX))
      
      setDockWidth(newWidth)
    }

    const handlePointerUp = () => {
      isResizingRef.current = false

      // Save to localStorage on pointer up
      localStorage.setItem(STORAGE_KEY, dockWidth.toString())

      // Remove window listeners
      window.removeEventListener("pointermove", handlePointerMove)
      window.removeEventListener("pointerup", handlePointerUp)
      window.removeEventListener("pointercancel", handlePointerUp)
    }

    const handlePointerDown = (e: PointerEvent) => {
      e.preventDefault()
      isResizingRef.current = true
      startWidthRef.current = dockWidth

      // Attach window listeners for move and up events
      window.addEventListener("pointermove", handlePointerMove)
      window.addEventListener("pointerup", handlePointerUp)
      window.addEventListener("pointercancel", handlePointerUp)
    }

    const handle = resizeHandleRef.current
    if (!handle) return

    // Only attach the pointerdown listener to the handle itself
    handle.addEventListener("pointerdown", handlePointerDown as EventListener)

    // Cleanup function removes only the handle listener
    // Window listeners are removed in handlePointerUp
    return () => {
      handle.removeEventListener("pointerdown", handlePointerDown as EventListener)
      // Clean up any lingering window listeners on unmount
      window.removeEventListener("pointermove", handlePointerMove)
      window.removeEventListener("pointerup", handlePointerUp)
      window.removeEventListener("pointercancel", handlePointerUp)
    }
  }, [dockWidth])

  // Define handleOpen callback before any early returns
  const handleOpen = useCallback(() => {
    if (previewState.openUrl) {
      // Open in same tab without forcing download
      window.location.assign(previewState.openUrl)
    }
  }, [previewState.openUrl])

  // Load preview when document changes
  useEffect(() => {
    if (!document || !open) {
      setPreviewState({
        loading: false,
        error: null,
        signedUrl: null,
        openUrl: null,
        text: null,
        isTruncated: false,
      })
      return
    }

    const loadPreview = async () => {
      setPreviewState((prev) => ({ ...prev, loading: true, error: null }))

      try {
        const mimeType = document.mime_type

        // PDF: get preview signed URL (inline, not forced download)
        if (mimeType === "application/pdf") {
          // Check cache first (60s TTL)
          const now = Date.now()
          if (urlCacheRef.current && urlCacheRef.current.expiresAt > now) {
            setPreviewState({
              loading: false,
              error: null,
              signedUrl: urlCacheRef.current.url,
              openUrl: null,
              text: null,
              isTruncated: false,
            })
            return
          }

          const result = await getSignedPreviewUrl({ document_id: document.id, expires_in: 120 })

          if (result.success && result.data) {
            urlCacheRef.current = {
              url: result.data.url,
              expiresAt: now + 60000, // Cache for 60s
            }

            setPreviewState({
              loading: false,
              error: null,
              signedUrl: result.data.url,
              openUrl: null,
              text: null,
              isTruncated: false,
            })
          } else {
            throw new Error(result.error || "Failed to get preview URL")
          }
        }
        // DOCX/XLSX: get open URL for opening with default app
        else if (
          ["application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "application/msword",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "application/vnd.ms-excel"].includes(mimeType)
        ) {
          const result = await getSignedOpenUrl({ document_id: document.id, expires_in: 120 })

          if (result.success && result.data) {
            setPreviewState({
              loading: false,
              error: null,
              signedUrl: null,
              openUrl: result.data.url,
              text: null,
              isTruncated: false,
            })
          } else {
            throw new Error(result.error || "Failed to get open URL")
          }
        }
        // Text/CSV: get preview text
        else if (mimeType === "text/plain" || mimeType === "text/csv") {
          const result = await getPreviewText({ document_id: document.id, maxBytes: 200000 })

          if (result.success && result.data) {
            setPreviewState({
              loading: false,
              error: null,
              signedUrl: null,
              openUrl: null,
              text: result.data.text,
              isTruncated: result.data.isTruncated,
            })
          } else {
            throw new Error(result.error || "Failed to load text preview")
          }
        }
        // Other types: no preview
        else {
          setPreviewState({
            loading: false,
            error: null,
            signedUrl: null,
            openUrl: null,
            text: null,
            isTruncated: false,
          })
        }
      } catch (err) {
        console.error("[v0] Error loading preview:", err)
        setPreviewState({
          loading: false,
          error: err instanceof Error ? err.message : "Failed to load preview",
          signedUrl: null,
          openUrl: null,
          text: null,
          isTruncated: false,
        })
      }
    }

    loadPreview()
  }, [document, open])

  if (!document) return null

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
  }

  const canPreview = [
    "application/pdf",
    "text/plain",
    "text/csv",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-excel",
  ].includes(document.mime_type)

  const handleResizeStart = (e: React.PointerEvent) => {
    e.preventDefault()
    // Pointer capture is set up in the useEffect above
  }

  const maxWidth = typeof window !== "undefined" ? (window.innerWidth * MAX_WIDTH_VW) / 100 : 1000

  const handlePointerDownOutside = (e: React.PointerEvent) => {
    // Prevent closing when clicking outside the dock
    e.preventDefault()
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent 
        side="right" 
        className="w-full sm:max-w-none flex flex-col p-0"
        style={{
          width: dockWidth,
          minWidth: MIN_WIDTH,
          maxWidth: maxWidth,
        }}
        onPointerDownOutside={handlePointerDownOutside}
      >
        {/* Resize handle on left edge */}
        <div 
          ref={resizeHandleRef}
          className="absolute left-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-primary/20 transition-colors group z-50"
          onPointerDown={handleResizeStart}
        >
          <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-12 bg-border group-hover:bg-primary/40 rounded-r transition-colors" />
        </div>

        <SheetHeader className="px-6 py-4 border-b border-border">
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1 min-w-0">
              <SheetTitle className="text-lg font-semibold truncate">{document.original_filename}</SheetTitle>
              <SheetDescription className="text-sm space-y-1 mt-2">
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">Type:</span>
                  <span className="font-medium">{document.mime_type}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">Size:</span>
                  <span className="font-medium">{formatBytes(document.size_bytes)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">Uploaded:</span>
                  <span className="font-medium">{formatDate(document.created_at)}</span>
                </div>
              </SheetDescription>
            </div>
          </div>

          <div className="flex items-center gap-2 mt-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onDownload(document.id, document.original_filename)}
              disabled={isDownloading || isDeleting}
              className="gap-2"
            >
              {isDownloading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Downloading...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Download
                </>
              )}
            </Button>
            {previewState.openUrl && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleOpen}
                disabled={isDownloading || isDeleting}
                className="gap-2"
              >
                <FileText className="w-4 h-4" />
                Open
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onDelete(document.id, document.original_filename)}
              disabled={isDownloading || isDeleting}
              className="gap-2 text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/20"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4" />
                  Delete
                </>
              )}
            </Button>
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-hidden">
          {previewState.loading ? (
            <div className="h-full flex items-center justify-center">
              <div className="text-center space-y-2">
                <Loader2 className="w-8 h-8 animate-spin mx-auto text-muted-foreground" />
                <p className="text-sm text-muted-foreground">Loading preview...</p>
              </div>
            </div>
          ) : previewState.error ? (
            <div className="h-full flex items-center justify-center p-6">
              <div className="text-center space-y-2">
                <AlertCircle className="w-8 h-8 mx-auto text-red-500" />
                <p className="text-sm text-red-600 dark:text-red-400">{previewState.error}</p>
              </div>
            </div>
          ) : previewState.signedUrl ? (
            // PDF preview inline
            <iframe
              src={previewState.signedUrl}
              className="w-full h-full border-0"
              title={`Preview of ${document.original_filename}`}
            />
          ) : previewState.text !== null ? (
            // Text/CSV preview
            <ScrollArea className="h-full">
              <div className="p-6">
                {previewState.isTruncated && (
                  <div className="mb-4 p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded text-sm text-amber-800 dark:text-amber-200">
                    Preview truncated to first 200KB. Download to view full content.
                  </div>
                )}
                <pre className="text-xs font-mono whitespace-pre-wrap break-words bg-muted p-4 rounded">
                  {previewState.text}
                </pre>
              </div>
            </ScrollArea>
          ) : previewState.openUrl ? (
            // DOCX/XLSX: no inline preview
            <div className="h-full flex items-center justify-center p-6">
              <div className="text-center space-y-4">
                <FileText className="w-16 h-16 mx-auto text-muted-foreground/50" />
                <div className="space-y-2">
                  <p className="text-lg font-medium">No inline preview available</p>
                  <p className="text-sm text-muted-foreground">
                    This file type cannot be previewed in the browser.
                    <br />
                    Click "Open" to use your device's default app.
                  </p>
                </div>
              </div>
            </div>
          ) : !canPreview ? (
            // No preview available for other types
            <div className="h-full flex items-center justify-center p-6">
              <div className="text-center space-y-4">
                <FileText className="w-16 h-16 mx-auto text-muted-foreground/50" />
                <div className="space-y-2">
                  <p className="text-lg font-medium">No preview available</p>
                  <p className="text-sm text-muted-foreground">
                    Preview is not supported for this file type.
                    <br />
                    Download the file to view it.
                  </p>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}
