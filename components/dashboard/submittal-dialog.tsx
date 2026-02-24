"use client"

import { useRef } from "react"
import { useToast } from "@/hooks/use-toast"

import type React from "react"

import { useState, useEffect } from "react"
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

  // Ref to document list for triggering refresh after batch upload
  const documentListRef = useRef<DocumentListRef>(null)

  useEffect(() => {
    if (open) {
      if (mode === "edit" && initialSubmittal) {
        setFormData({
          title: initialSubmittal.title,
          anchor_date: initialSubmittal.anchor_date,
          lead_time: initialSubmittal.lead_time.toString(),
        })
      } else {
        setFormData({
          title: "",
          anchor_date: "",
          lead_time: "",
        })
      }
    }
  }, [open, mode, initialSubmittal])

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

        if (error) {
          console.error("[v0] Error updating submittal:", error)
          throw new Error("Failed to update submittal. Please try again.")
        }
      } else {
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

        const { error: insertError } = await supabase.from("submittals").insert({
          title: formData.title,
          project: projectName || "",
          project_id: projectId,
          organization_id: profile.organization_id,
          status: "Unplanned",
          anchor_date: formData.anchor_date,
          due_date: dueDate.toISOString().split("T")[0],
          lead_time: leadTimeDays,
        })

        if (insertError) throw insertError
      }

      onOpenChange(false)
      if (onSuccess) onSuccess()
    } catch (error) {
      console.error(`Error ${mode === "edit" ? "updating" : "creating"} submittal:`, error)
      const errorMessage =
        error instanceof Error ? error.message : `Failed to ${mode === "edit" ? "update" : "create"} submittal`
      alert(errorMessage)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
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
                ? // Display preview using correct calculation (subtract lead time)
                  formatDate(calculateDueDate(formData.anchor_date, Number.parseInt(formData.lead_time) || 0))
                : "N/A"}
            </p>

            {mode === "edit" && initialSubmittal && projectId && (
              <div className="space-y-3 pt-4 border-t border-gray-200 dark:border-gray-700">
                <Label>Documents</Label>
                <UploadQueue
                  context="submittal"
                  submittalId={initialSubmittal.id}
                  projectId={projectId}
                  onBatchComplete={() => {
                    // Trigger document list refresh after batch upload completes
                    documentListRef.current?.refresh()
                  }}
                />
                <DocumentList ref={documentListRef} submittalId={initialSubmittal.id} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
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
  )
}
