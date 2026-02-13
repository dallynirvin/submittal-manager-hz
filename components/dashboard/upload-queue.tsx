"use client"

import React from "react"
import { useState, useCallback, useRef, useEffect } from "react"
import { Upload, X, RefreshCw, Check, AlertCircle, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { createBrowserClient } from "@/lib/supabase/client"
import { registerDocument, deleteDocument } from "@/lib/actions/documents"
import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"

// ============================================================================
// TYPES
// ============================================================================

type UploadStatus = "queued" | "registering" | "uploading" | "success" | "failed"

interface QueuedFile {
  id: string
  file: File
  fingerprint: string
  status: UploadStatus
  error?: string
  documentId?: string
  bucket?: string
  path?: string
  attemptCount: number
}

interface UploadQueueProps {
  context: "submittal" | "bulk"
  submittalId?: string
  projectId?: string
  onComplete?: () => void
  className?: string
}

// ============================================================================
// CONSTANTS
// ============================================================================

const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
  "text/plain",
]

const MAX_FILE_SIZE = 50 * 1024 * 1024

const CONCURRENCY_CONFIG = {
  submittal: 2,
  bulk: 1,
}

const MAX_RETRY_ATTEMPTS = 2

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function createFileFingerprint(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}:${file.type}`
}

// ============================================================================
// COMPONENT
// ============================================================================

export function UploadQueue({
  context,
  submittalId,
  projectId,
  onComplete,
  className,
}: UploadQueueProps) {
  const { toast } = useToast()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [queuedFiles, setQueuedFiles] = useState<QueuedFile[]>([])
  const [isDragging, setIsDragging] = useState(false)
  const [isRateLimited, setIsRateLimited] = useState(false)
  const [rateLimitCountdown, setRateLimitCountdown] = useState(0)
  
  const activeUploadsRef = useRef(0)
  const processingRef = useRef(false)
  const seenFingerprintsRef = useRef<Set<string>>(new Set())
  const didInitRef = useRef(false)
  const registerDocumentCountRef = useRef(0)
  const lastLogTimeRef = useRef(0)

  const maxConcurrency = CONCURRENCY_CONFIG[context]

  // Countdown timer
  useEffect(() => {
    if (rateLimitCountdown > 0) {
      const timer = setTimeout(() => {
        setRateLimitCountdown((prev) => prev - 1)
      }, 1000)
      return () => clearTimeout(timer)
    } else if (isRateLimited && rateLimitCountdown === 0) {
      setIsRateLimited(false)
    }
  }, [rateLimitCountdown, isRateLimited])

  // Log rate monitoring
  const logRegisterDocumentCall = useCallback(() => {
    registerDocumentCountRef.current++
    const now = Date.now()
    if (process.env.NODE_ENV === "development" && now - lastLogTimeRef.current > 5000) {
      console.log(`[v0] registerDocument calls in last 5s: ${registerDocumentCountRef.current}`)
      registerDocumentCountRef.current = 0
      lastLogTimeRef.current = now
    }
  }, [])

  const validateFile = (file: File): { valid: boolean; error?: string } => {
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      return {
        valid: false,
        error: "Invalid file type. Only PDF, Word, Excel, CSV, and TXT files are allowed.",
      }
    }
    if (file.size > MAX_FILE_SIZE) {
      return { valid: false, error: `File too large. Maximum size is 50MB.` }
    }
    return { valid: true }
  }

  const uploadFile = useCallback(
    async (queuedFile: QueuedFile) => {
      if (process.env.NODE_ENV === "development") {
        console.log("[v0] Starting upload for:", queuedFile.file.name)
      }

      const supabase = createBrowserClient()
      let documentId: string | undefined

      try {
        setQueuedFiles((prev) =>
          prev.map((f) => 
            f.id === queuedFile.id 
              ? { ...f, status: "registering", attemptCount: f.attemptCount + 1 } 
              : f
          )
        )

        logRegisterDocumentCall()

        const registerResult = await registerDocument({
          original_filename: queuedFile.file.name,
          mime_type: queuedFile.file.type as any,
          size_bytes: queuedFile.file.size,
          submittal_id: submittalId || null,
          project_id: projectId || null,
        })

        if (!registerResult.success || !registerResult.data) {
          if (registerResult.error === "RATE_LIMITED" || 
              registerResult.error?.includes("429") || 
              registerResult.error?.includes("Too Many") ||
              registerResult.error?.includes("Rate limited")) {
            
            const retryAfter = (registerResult as any).retryAfterMs || 60000
            setIsRateLimited(true)
            setRateLimitCountdown(Math.floor(retryAfter / 1000))
            
            console.log(`[v0] Rate limited - pausing queue for ${retryAfter}ms`)
            
            setQueuedFiles((prev) =>
              prev.map((f) => 
                f.id === queuedFile.id 
                  ? { ...f, status: "queued" } 
                  : f
              )
            )
            return
          }
          
          throw new Error(registerResult.error || "Failed to register document")
        }

        documentId = registerResult.data.documentId
        const { bucket, path } = registerResult.data

        if (process.env.NODE_ENV === "development") {
          console.log("[v0] Registered document:", documentId)
        }

        setQueuedFiles((prev) =>
          prev.map((f) =>
            f.id === queuedFile.id
              ? { ...f, status: "uploading", documentId, bucket, path }
              : f
          )
        )

        const { error: uploadError } = await supabase.storage
          .from(bucket)
          .upload(path, queuedFile.file, {
            contentType: queuedFile.file.type,
            upsert: false,
          })

        if (uploadError) {
          throw new Error(uploadError.message)
        }

        if (process.env.NODE_ENV === "development") {
          console.log("[v0] Upload successful:", queuedFile.file.name)
        }

        setQueuedFiles((prev) =>
          prev.map((f) => (f.id === queuedFile.id ? { ...f, status: "success" } : f))
        )

        if (onComplete) {
          setTimeout(() => onComplete(), 100)
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : "Unknown error"
        console.error("[v0] Upload error:", errorMessage)

        if (documentId) {
          try {
            await deleteDocument(documentId)
            if (process.env.NODE_ENV === "development") {
              console.log("[v0] Cleaned up orphan document:", documentId)
            }
          } catch (cleanupError) {
            console.error("[v0] Failed to cleanup orphan document:", cleanupError)
          }
        }

        setQueuedFiles((prev) =>
          prev.map((f) =>
            f.id === queuedFile.id ? { ...f, status: "failed", error: errorMessage } : f
          )
        )
      }
    },
    [submittalId, projectId, onComplete, logRegisterDocumentCall]
  )

  const processQueue = useCallback(() => {
    if (processingRef.current) return
    if (isRateLimited) return

    processingRef.current = true

    const nextFile = queuedFiles.find((f) => f.status === "queued")
    
    if (nextFile && activeUploadsRef.current < maxConcurrency) {
      activeUploadsRef.current++

      if (process.env.NODE_ENV === "development") {
        console.log("[v0] Processing queue item:", nextFile.file.name, "Active uploads:", activeUploadsRef.current)
      }

      uploadFile(nextFile).finally(() => {
        activeUploadsRef.current--
        processingRef.current = false
        processQueue()
      })
    } else {
      processingRef.current = false
    }
  }, [queuedFiles, maxConcurrency, uploadFile, isRateLimited])

  useEffect(() => {
    if (!didInitRef.current) {
      didInitRef.current = true
      return
    }

    const hasQueuedFiles = queuedFiles.some((f) => f.status === "queued")
    if (hasQueuedFiles && !isRateLimited) {
      processQueue()
    }
  }, [queuedFiles, processQueue, isRateLimited])

  const addFiles = useCallback((files: FileList | File[]) => {
    const fileArray = Array.from(files)
    const newQueuedFiles: QueuedFile[] = []

    for (const file of fileArray) {
      const fingerprint = createFileFingerprint(file)

      if (seenFingerprintsRef.current.has(fingerprint)) {
        if (process.env.NODE_ENV === "development") {
          console.log("[v0] Skipping duplicate file:", file.name)
        }
        continue
      }

      const validation = validateFile(file)
      seenFingerprintsRef.current.add(fingerprint)

      newQueuedFiles.push({
        id: `${Date.now()}-${Math.random().toString(36).substring(7)}`,
        file,
        fingerprint,
        status: validation.valid ? "queued" : "failed",
        error: validation.error,
        attemptCount: 0,
      })
    }

    if (newQueuedFiles.length > 0) {
      if (process.env.NODE_ENV === "development") {
        console.log("[v0] Adding files to queue:", newQueuedFiles.length)
      }
      setQueuedFiles((prev) => [...prev, ...newQueuedFiles])
    }
  }, [])

  const retryFile = useCallback((fileId: string) => {
    setQueuedFiles((prev) =>
      prev.map((f) => {
        if (f.id === fileId) {
          if (f.attemptCount >= MAX_RETRY_ATTEMPTS) {
            toast({
              title: "Max retries reached",
              description: `${f.file.name} has failed ${MAX_RETRY_ATTEMPTS} times. Please try again later.`,
              variant: "destructive",
            })
            return f
          }
          return { ...f, status: "queued" as const, error: undefined }
        }
        return f
      })
    )
  }, [toast])

  const removeFile = useCallback((fileId: string) => {
    setQueuedFiles((prev) => {
      const file = prev.find((f) => f.id === fileId)
      if (file) {
        seenFingerprintsRef.current.delete(file.fingerprint)
      }
      return prev.filter((f) => f.id !== fileId)
    })
  }, [])

  const clearCompleted = useCallback(() => {
    setQueuedFiles((prev) => {
      const completed = prev.filter((f) => f.status === "success")
      completed.forEach((f) => seenFingerprintsRef.current.delete(f.fingerprint))
      return prev.filter((f) => f.status !== "success")
    })
  }, [])

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(true)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)

    const files = e.dataTransfer.files
    if (files.length > 0) {
      addFiles(files)
    }
  }

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (files && files.length > 0) {
      addFiles(files)
    }
    e.target.value = ""
  }

  const stats = {
    total: queuedFiles.length,
    queued: queuedFiles.filter((f) => f.status === "queued").length,
    active: queuedFiles.filter((f) => f.status === "registering" || f.status === "uploading").length,
    success: queuedFiles.filter((f) => f.status === "success").length,
    failed: queuedFiles.filter((f) => f.status === "failed").length,
  }

  return (
    <div className={cn("space-y-3", className)}>
      {isRateLimited && (
        <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-amber-800 dark:text-amber-200">
                Rate limited - Queue paused
              </p>
              <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
                {rateLimitCountdown > 0 
                  ? `Resuming in ${rateLimitCountdown} seconds...` 
                  : "Resuming..."}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setIsRateLimited(false)
                setRateLimitCountdown(0)
              }}
              className="h-8"
            >
              Resume now
            </Button>
          </div>
        </div>
      )}

      <div
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        className={cn(
          "border-2 border-dashed rounded-lg p-6 transition-colors",
          isDragging
            ? "border-blue-500 bg-blue-50 dark:bg-blue-950/20"
            : "border-gray-300 dark:border-gray-700 hover:border-gray-400 dark:hover:border-gray-600"
        )}
      >
        <div className="flex flex-col items-center gap-2 text-center">
          <Upload className="w-8 h-8 text-gray-400" />
          <div>
            <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
              Drag and drop files here
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              or click to select (PDF, Word, Excel, CSV, TXT • Max 50MB)
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
            onChange={handleFileInputChange}
            className="hidden"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={isRateLimited}
          >
            Select Files
          </Button>
        </div>
      </div>

      {stats.total > 0 && (
        <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-400">
          <div className="flex items-center gap-3">
            <span>Total: {stats.total}</span>
            {stats.active > 0 && (
              <span className="flex items-center gap-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                Uploading: {stats.active}
              </span>
            )}
            {stats.success > 0 && <span className="text-green-600">Success: {stats.success}</span>}
            {stats.failed > 0 && <span className="text-red-600">Failed: {stats.failed}</span>}
          </div>
          {stats.success > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearCompleted}
              className="h-6 text-xs"
            >
              Clear completed
            </Button>
          )}
        </div>
      )}

      {queuedFiles.length > 0 && (
        <div className="space-y-2 max-h-60 overflow-y-auto">
          {queuedFiles.map((queuedFile) => (
            <div
              key={queuedFile.id}
              className="flex items-center gap-2 p-2 rounded border border-gray-200 dark:border-gray-700 text-sm"
            >
              <div className="flex-shrink-0">
                {queuedFile.status === "success" && (
                  <Check className="w-4 h-4 text-green-600" />
                )}
                {queuedFile.status === "failed" && (
                  <AlertCircle className="w-4 h-4 text-red-600" />
                )}
                {(queuedFile.status === "registering" || queuedFile.status === "uploading") && (
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                )}
                {queuedFile.status === "queued" && (
                  <div className="w-4 h-4 rounded-full border-2 border-gray-300 dark:border-gray-600" />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <p className="font-medium text-gray-900 dark:text-gray-100 truncate">
                  {queuedFile.file.name}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {queuedFile.status === "queued" && "Queued"}
                  {queuedFile.status === "registering" && "Registering..."}
                  {queuedFile.status === "uploading" && "Uploading..."}
                  {queuedFile.status === "success" && "Uploaded"}
                  {queuedFile.status === "failed" && queuedFile.error}
                </p>
              </div>

              <div className="flex items-center gap-1 flex-shrink-0">
                {queuedFile.status === "failed" && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => retryFile(queuedFile.id)}
                    className="h-7 px-2"
                  >
                    <RefreshCw className="w-3 h-3" />
                  </Button>
                )}
                {queuedFile.status !== "registering" &&
                  queuedFile.status !== "uploading" && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeFile(queuedFile.id)}
                      className="h-7 px-2"
                    >
                      <X className="w-3 h-3" />
                    </Button>
                  )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
