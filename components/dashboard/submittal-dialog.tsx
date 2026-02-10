"use client"

import type React from "react"

import { useState, useEffect, useRef } from "react"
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
import { DocumentList } from "./document-list"
import { registerDocument } from "@/lib/actions/documents"
import { Upload, Loader2 } from "lucide-react"
import { useToast } from "@/hooks/use-toast"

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
  const { toast } = useToast()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [uploadingFiles, setUploadingFiles] = useState<string[]>([])
  const [documentRefreshKey, setDocumentRefreshKey] = useState(0)
  const [formData, setFormData] = useState({
    title: "",
    anchor_date: "",
    lead_time: "",
  })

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

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    if (!initialSubmittal?.id) return

    const ALLOWED_MIME_TYPES = [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // .docx
      "application/msword", // .doc
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", // .xlsx
      "application/vnd.ms-excel", // .xls
      "text/csv",
      "text/plain",
    ]
    const MAX_FILE_SIZE = 50 * 1024 * 1024 // 50MB

    const fileArray = Array.from(files)
    const supabase = createBrowserClient()

    setIsUploading(true)

    for (const file of fileArray) {
      setUploadingFiles((prev) => [...prev, file.name])

      try {
        // Client-side validation
        if (!ALLOWED_MIME_TYPES.includes(file.type)) {
          toast({
            title: "Invalid file type",
            description: `${file.name}: Only PDF, Word, Excel, CSV, and TXT files are allowed`,
            variant: "destructive",
          })
          continue
        }

        if (file.size > MAX_FILE_SIZE) {
          toast({
            title: "File too large",
            description: `${file.name}: Maximum file size is 50MB`,
            variant: "destructive",
          })
          continue
        }

        // Register document metadata with server
        const registerResult = await registerDocument({
          original_filename: file.name,
          mime_type: file.type as any,
          size_bytes: file.size,
          submittal_id: initialSubmittal.id,
          project_id: projectId || null,
        })

        if (!registerResult.success || !registerResult.data) {
          throw new Error(registerResult.error || "Failed to register document")
        }

        const { documentId, bucket, path } = registerResult.data

        // Upload file to Supabase Storage
        const { error: uploadError } = await supabase.storage
          .from(bucket)
          .upload(path, file, {
            contentType: file.type,
            upsert: false,
          })

        if (uploadError) {
          throw new Error(uploadError.message)
        }

        toast({
          title: "Upload successful",
          description: `${file.name} uploaded successfully`,
        })
      } catch (error) {
        console.error("[v0] Upload error:", error)
        toast({
          title: "Upload failed",
          description: `${file.name}: ${error instanceof Error ? error.message : "Unknown error"}`,
          variant: "destructive",
        })
      } finally {
        setUploadingFiles((prev) => prev.filter((name) => name !== file.name))
      }
    }

    setIsUploading(false)
    setDocumentRefreshKey((prev) => prev + 1)
    
    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = ""
    }
  }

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

            {mode === "edit" && initialSubmittal && (
              <div className="space-y-3 pt-4 border-t border-gray-200 dark:border-gray-700">
                <div className="flex items-center justify-between">
                  <Label>Documents</Label>
                  <div className="flex items-center gap-2">
                    {isUploading && (
                      <span className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Uploading...
                      </span>
                    )}
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
                      onChange={(e) => handleFileUpload(e.target.files)}
                      className="hidden"
                      disabled={isUploading}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploading}
                    >
                      <Upload className="w-4 h-4 mr-2" />
                      Upload
                    </Button>
                  </div>
                </div>
                {uploadingFiles.length > 0 && (
                  <div className="text-xs text-gray-600 dark:text-gray-400 space-y-1">
                    {uploadingFiles.map((filename) => (
                      <div key={filename} className="flex items-center gap-2">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        {filename}
                      </div>
                    ))}
                  </div>
                )}
                <DocumentList submittalId={initialSubmittal.id} refreshKey={documentRefreshKey} />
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
