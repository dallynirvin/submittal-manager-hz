"use client"

import { useState } from "react"
import { X, Maximize2, Minimize2 } from "lucide-react"
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable"
import { Button } from "@/components/ui/button"
import { DocumentList, type DocumentListRef } from "@/components/dashboard/document-list"
import { UploadQueue } from "@/components/dashboard/upload-queue"
import { DocumentPreviewPanel } from "./document-preview-panel"
import type { SubmittalDocument } from "@/lib/hooks/use-submittal-documents"
import type { ImperativePanelHandle } from "react-resizable-panels"
import { useRef, useEffect } from "react"

interface DocumentsSplitViewProps {
  submittalId: string
  projectId: string
  onBatchComplete?: () => void
}

export function DocumentsSplitView({ submittalId, projectId, onBatchComplete }: DocumentsSplitViewProps) {
  const [selectedDocument, setSelectedDocument] = useState<SubmittalDocument | null>(null)
  const [isExpanded, setIsExpanded] = useState(false)
  const documentListRef = useRef<DocumentListRef>(null)
  const previewPanelRef = useRef<ImperativePanelHandle>(null)

  const handleDocumentSelect = (doc: SubmittalDocument | null) => {
    setSelectedDocument(doc)
    if (doc && previewPanelRef.current) {
      // Expand the preview panel if collapsed
      const size = previewPanelRef.current.getSize()
      if (size === 0) {
        previewPanelRef.current.resize(35)
      }
    }
  }

  const handleClosePreview = () => {
    setSelectedDocument(null)
    if (previewPanelRef.current) {
      previewPanelRef.current.collapse()
    }
  }

  const handleToggleExpand = () => {
    if (previewPanelRef.current) {
      if (isExpanded) {
        previewPanelRef.current.resize(35)
      } else {
        previewPanelRef.current.resize(70)
      }
      setIsExpanded(!isExpanded)
    }
  }

  const handleBatchComplete = () => {
    documentListRef.current?.refresh()
    if (onBatchComplete) {
      onBatchComplete()
    }
  }

  return (
    <ResizablePanelGroup direction="horizontal" className="min-h-[400px] rounded-lg border border-border">
      {/* Left panel: document list + upload queue */}
      <ResizablePanel defaultSize={65} minSize={30}>
        <div className="h-full flex flex-col p-4 overflow-hidden">
          <UploadQueue
            context="submittal"
            submittalId={submittalId}
            projectId={projectId}
            onBatchComplete={handleBatchComplete}
          />
          <div className="mt-4 flex-1 overflow-hidden">
            <DocumentList
              ref={documentListRef}
              submittalId={submittalId}
              onDocumentSelect={handleDocumentSelect}
              selectedDocumentId={selectedDocument?.id}
            />
          </div>
        </div>
      </ResizablePanel>

      {/* Resize handle - only visible when preview is open */}
      {selectedDocument && (
        <>
          <ResizableHandle withHandle />

          {/* Right panel: document preview */}
          <ResizablePanel
            ref={previewPanelRef}
            defaultSize={35}
            minSize={25}
            maxSize={70}
            collapsible
            collapsedSize={0}
          >
            <div className="h-full flex flex-col">
              {/* Header with close and expand buttons */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-muted/30">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <h3 className="text-sm font-medium truncate">{selectedDocument.original_filename}</h3>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleToggleExpand}
                    className="h-7 w-7 p-0"
                    title={isExpanded ? "Restore width" : "Expand width"}
                  >
                    {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleClosePreview}
                    className="h-7 w-7 p-0"
                    title="Close preview"
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              {/* Preview content */}
              <div className="flex-1 overflow-hidden min-h-0">
                <DocumentPreviewPanel document={selectedDocument} />
              </div>
            </div>
          </ResizablePanel>
        </>
      )}
    </ResizablePanelGroup>
  )
}
