"use client"

import { useRef, useState, useEffect, useCallback } from "react"
import type React from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { DatePicker } from "@/components/ui/date-picker"
import { createBrowserClient } from "@/lib/supabase/client"
import { calculateDueDate, formatDate } from "@/lib/utils/date-helpers"
import { DocumentList, type DocumentListRef } from "./document-list"
import { UploadQueue } from "./upload-queue"
import { AttachExistingDocuments } from "@/components/documents/attach-existing-documents"
import { linkDocumentToSubmittal } from "@/lib/actions/documents"
import { Paperclip } from "lucide-react"

type SubmittalDialogProps = {
  mode: "create" | "edit"
  open: boolean
  onOpenChange: (open: boolean) => void
  initialSubmittal?: {
    id: string
    title: string
    anchor_date: string
    lead_time: number
  }
  projectId?: string
  projectName?: string
  onSuccess?: () => void
}

export function SubmittalDialog({
  mode,
  open,
  onOpenChange,
  initialSubmittal,
  projectId,
  projectName,
  onSuccess,
}: SubmittalDialogProps) {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [formData, setFormData] = useState({
    title: "",
    anchor_date: "",
    lead_time: "",
  })

  // Ref to document list for triggering a single refresh after batch operations
  const documentListRef = useRef<DocumentListRef>(null)

  // Picker dialog state
  const [attachPickerOpen, setAttachPickerOpen] = useState(false)

  /**
   * Pending document IDs collected in create-mode.
   * They are linked to the new submittal after the insert succeeds.
   * In edit-mode this is also used to populate alreadyAttachedIds for the picker.
   */
  const [pendingDocumentIds, setPendingDocumentIds] = useState<Set<string>>(new Set())

  const addPendingDocumentId = useCallback((documentId: string) => {
    setPendingDocumentIds((prev) => new Set(prev).add(documentId))
  }, [])

  useEffect(() => {
    if (open) {
      if (mode === "edit" && initialSubmittal) {
        setFormData({
          title: initialSubmittal.title,
          anchor_date: initialSubmittal.anchor_date,
          lead_time: initialSubmittal.lead_time.toString(),
        })
      } else {
        setFormData({ title: "", anchor_date: "", lead_time: "" })
      }
      setPendingDocumentIds(new Set())
    }
  }, [open, mode, initialSubmittal])

  // Link all pending document IDs to a newly-created submittal, one at a time
  const linkPendingDocuments = useCallback(
    async (submittalId: string, docIds: Set<string>) => {
      for (const documentId of docIds) {
        // Treat 409/23505 as success — handled inside the action
        await linkDocumentToSubmittal({ documentId, submittalId })
      }
    },
    []
  )

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSubmitting(true)

    try {
      if (!formData.anchor_date || formData.anchor_date.trim() === "") {
        throw new Error("Please select an anchor date")
      }
      if (!formData.title || formData.title.trim() === "") {
        throw new Error("Please enter a submittal title")
      }

      const supabase = createBrowserClient()
      const leadTimeDays = formData.lead_time === "" ? 0 : Number.parseInt(formData.lead_time)
      const anchorDate = new Date(formData.anchor_date)
      if (isNaN(anchorDate.getTime())) {
        throw new Error("Invalid anchor date. Please select a valid date.")
      }
      const dueDate = calculateDueDate(anchorDate, leadTimeDays)

      if (mode === "edit") {
        if (!initialSubmittal) throw new Error("No submittal to edit")

        const { error } = await supabase
          .from("submittals")
          .update({
            title: formData.title,
            anchor_date: formData.anchor_date,
            lead_time: leadTimeDays,
            due_date: dueDate.toISOString().split("T")[0],
          })
          .eq("id", initialSubmittal.id)

        if (error) throw new Error("Failed to update submittal. Please try again.")

      } else {
        // Create mode
        if (!projectId) throw new Error("Project ID is required for creating submittals")

        const {
          data: { user },
        } = await supabase.auth.getUser()
        if (!user) throw new Error("User not authenticated")

        const { data: profile } = await supabase
          .from("user_profiles")
          .select("organization_id")
          .eq("id", user.id)
          .single()
        if (!profile) throw new Error("User profile not found")

        const { data: newSubmittal, error: insertError } = await supabase
          .from("submittals")
          .insert({
            title: formData.title,
            project: projectName || "",
            project_id: projectId,
            organization_id: profile.organization_id,
            status: "Unplanned",
            anchor_date: formData.anchor_date,
            due_date: dueDate.toISOString().split("T")[0],
            lead_time: leadTimeDays,
          })
          .select("id")
          .single()

        if (insertError) throw insertError

        // Link all pending documents to the newly created submittal
        if (pendingDocumentIds.size > 0 && newSubmittal?.id) {
          await linkPendingDocuments(newSubmittal.id, pendingDocumentIds)
        }
      }

      onOpenChange(false)
      if (onSuccess) onSuccess()
    } catch (error) {
      console.error(`Error ${mode === "edit" ? "updating" : "creating"} submittal:`, error)
      const errorMessage =
        error instanceof Error
          ? error.message
          : `Failed to ${mode === "edit" ? "update" : "create"} submittal`
      alert(errorMessage)
    } finally {
      setIsSubmitting(false)
    }
  }

  // Whether we can show the documents section
  // Edit mode: always (needs initialSubmittal + projectId)
  // Create mode: needs projectId
  const canShowDocuments = !!projectId

  // For the picker, the set of IDs to mark as "already attached"
  // Edit mode: pending set (docs added this session via picker or upload)
  // Create mode: same pending set
  const attachedForPicker = pendingDocumentIds

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>{mode === "edit" ? "Edit Submittal" : "Create New Submittal"}</DialogTitle>
            <DialogDescription>
              {mode === "edit"
                ? "Update the submittal details below."
                : `Add a new submittal${projectName ? ` to ${projectName}` : ""}. Fill in the details below.`}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit}>
            <div className="space-y-4 py-4">
              {/* Title */}
              <div className="space-y-2">
                <Label htmlFor="title">Submittal Title</Label>
                <Input
                  id="title"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder="Enter submittal title"
                  required
                  disabled={isSubmitting}
                />
              </div>

              {/* Dates */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="anchor-date">Anchor Date</Label>
                  <DatePicker
                    value={formData.anchor_date}
                    onChange={(date) => setFormData({ ...formData, anchor_date: date })}
                    placeholder="Select anchor date"
                    required
                    disabled={isSubmitting}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lead-time">Lead Time (days)</Label>
                  <Input
                    id="lead-time"
                    type="number"
                    min="0"
                    value={formData.lead_time}
                    onChange={(e) => setFormData({ ...formData, lead_time: e.target.value })}
                    placeholder="0"
                    disabled={isSubmitting}
                  />
                </div>
              </div>

              <p className="text-xs text-gray-500 dark:text-gray-400">
                Due date will be calculated as:{" "}
                {formData.anchor_date && formData.lead_time !== ""
                  ? formatDate(calculateDueDate(formData.anchor_date, Number.parseInt(formData.lead_time) || 0))
                  : "N/A"}
              </p>

              {/* Documents section — shown in both create and edit if projectId is available */}
              {canShowDocuments && (
                <div className="space-y-3 pt-4 border-t border-gray-200 dark:border-gray-700">
                  {/* Section header with Attach existing button */}
                  <div className="flex items-center justify-between">
                    <Label>Documents</Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 gap-1 text-xs"
                      onClick={() => setAttachPickerOpen(true)}
                      disabled={isSubmitting}
                    >
                      <Paperclip className="w-3 h-3" />
                      Attach existing
                    </Button>
                  </div>

                  {/* Upload queue — always available when projectId exists */}
                  <UploadQueue
                    context="submittal"
                    projectId={projectId}
                    submittalId={mode === "edit" ? initialSubmittal?.id : undefined}
                    onDocumentUploaded={addPendingDocumentId}
                    onBatchComplete={() => {
                      if (mode === "edit") {
                        // One refresh after the whole batch
                        documentListRef.current?.refresh()
                      }
                      // In create mode nothing to refresh yet — list doesn't exist
                    }}
                  />

                  {/* Document list — only meaningful in edit mode (submittalId exists) */}
                  {mode === "edit" && initialSubmittal && (
                    <DocumentList ref={documentListRef} submittalId={initialSubmittal.id} />
                  )}

                  {/* Create mode: show count of pending attachments */}
                  {mode === "create" && pendingDocumentIds.size > 0 && (
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {pendingDocumentIds.size}{" "}
                      {pendingDocumentIds.size === 1 ? "document" : "documents"} will be attached
                      after saving.
                    </p>
                  )}
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting
                  ? mode === "edit"
                    ? "Saving..."
                    : "Creating..."
                  : mode === "edit"
                    ? "Save Changes"
                    : "Create Submittal"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Attach existing picker — rendered outside the main dialog to avoid nesting issues */}
      {canShowDocuments && (
        <AttachExistingDocuments
          open={attachPickerOpen}
          onOpenChange={setAttachPickerOpen}
          projectId={projectId}
          alreadyAttachedIds={attachedForPicker}
          submittalId={mode === "edit" ? initialSubmittal?.id : undefined}
          onAttach={addPendingDocumentId}
          onBatchComplete={() => {
            if (mode === "edit") {
              documentListRef.current?.refresh()
            }
          }}
        />
      )}
    </>
  )
}
