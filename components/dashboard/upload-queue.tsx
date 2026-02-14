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

type UploadStatus = "queued" | "registering" | "uploading" | "success" | "failed" | "paused"

interface QueuedFile {
  id: string
  file: File
  fingerprint: string
  documentId: string // Pre-generated, stable ID for idempotency
  status: UploadStatus
  error?: string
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

const MAX_FILE_SIZE = 50 * 1024 * 1024 // 50MB

const CONCURRENCY_CONFIG = {
  submittal: 3, // Conservative default
  bulk: 2,
}

const MAX_RETRY_ATTEMPTS = 2
const RATE_LIMIT_PAUSE_MS = 30000 // 30 seconds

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
  const [pauseUntilTs, setPauseUntilTs] = useState<number>(0)
  const [countdown, setCountdown] = useState(0)
  
  // Single-flight locks
  const processingLockRef = useRef(false)
  const inFlightIdsRef = useRef<Set<string>>(new Set())
  const seenFingerprintsRef = useRef<Set<string>>(new Set())
  const didInitRef = useRef(false)

  const maxConcurrency = CONCURRENCY_CONFIG[context]

  // Pause/countdown timer
  useEffect(() => {
    if (pauseUntilTs > 0) {
      const interval = setInterval(() => {
        const now = Date.now()
        const remaining = Math.max(0, Math.ceil((pauseUntilTs - now) / 1000))
        setCountdown(remaining)
        
        if (remaining === 0) {
          setPauseUntilTs(0)
          setCountdown(0)
        }
      }, 100)
      
      return () => clearInterval(interval)
    }
  }, [pauseUntilTs])

  // Validate file on add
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

  // Upload single file with idempotent registration
  const uploadFile = useCallback(
    async (queuedFile: QueuedFile) => {
      // Check in-flight lock for this specific file
      if (inFlightIdsRef.current.has(queuedFile.id)) {
        return
      }

      inFlightIdsRef.current.add(queuedFile.id)
      const supabase = createBrowserClient()

      try {
        // Step 1: Register document (idempotent with pre-generated documentId)
        setQueuedFiles((prev) =>
          prev.map((f) => 
            f.id === queuedFile.id 
              ? { ...f, status: "registering", attemptCount: f.attemptCount + 1 } 
              : f
          )
        )

        const registerResult = await registerDocument({
          documentId: queuedFile.documentId, // Pass pre-generated ID for idempotency
          original_filename: queuedFile.file.name,
          mime_type: queuedFile.file.type as any,
          size_bytes: queuedFile.file.size,
          submittal_id: submittalId || null,
          project_id: projectId || null,
        })

        if (!registerResult.success || !registerResult.data) {
          // Check for rate limit
          if (registerResult.error === "RATE_LIMITED") {
            const retryAfter = (registerResult as any).retryAfterMs || RATE_LIMIT_PAUSE_MS
            setPauseUntilTs(Date.now() + retryAfter)
            
            // Move file back to queued
            setQueuedFiles((prev) =>
              prev.map((f) => 
                f.id === queuedFile.id 
                  ? { ...f, status: "paused" } 
                  : f
              )
            )
            
            inFlightIdsRef.current.delete(queuedFile.id)
            return
          }
          
          throw new Error(registerResult.error || "Failed to register document")
        }

        const { bucket, path } = registerResult.data

        // Step 2: Upload to storage
        setQueuedFiles((prev) =>
          prev.map((f) =>
            f.id === queuedFile.id
              ? { ...f, status: "uploading", bucket, path }
              : f
          )
        )

        const { error: uploadError } = await supabase.storage
          .from(bucket)
          .upload(path, queuedFile.file, {
            contentType: queuedFile.file.type,
            upsert: false, // Fail on conflict to detect duplicates
          })

        if (uploadError) {
          // Check for 409 conflict - file already exists, treat as success
          const errorStr = uploadError.message || JSON.stringify(uploadError)
          const is409 = 
            errorStr.includes("409") ||
            errorStr.includes("Duplicate") ||
            errorStr.includes("already exists") ||
            (uploadError as any).statusCode === "409" ||
            (uploadError as any).error === "Duplicate"
          
          if (is409) {
            console.log(`[v0] Storage file already exists, treating as success: ${path}`)
            setQueuedFiles((prev) =>
              prev.map((f) => (f.id === queuedFile.id ? { ...f, status: "success" } : f))
            )
            
            if (onComplete) {
              setTimeout(() => onComplete(), 100)
            }
            
            inFlightIdsRef.current.delete(queuedFile.id)
            return
          }
          
          throw new Error(uploadError.message)
        }

        // Step 3: Success
        setQueuedFiles((prev) =>
          prev.map((f) => (f.id === queuedFile.id ? { ...f, status: "success" } : f))
        )

        if (onComplete) {
          setTimeout(() => onComplete(), 100)
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error)

        // Check if this is a 409 conflict that wasn't caught earlier
        const is409 = 
          errorMessage.includes("409") ||
          errorMessage.includes("Duplicate") ||
          errorMessage.includes("already exists") ||
          errorMessage.includes("statusCode")
        
        if (is409) {
          console.log(`[v0] Storage 409 caught in catch block, treating as success: ${errorMessage}`)
          setQueuedFiles((prev) =>
            prev.map((f) => (f.id === queuedFile.id ? { ...f, status: "success" } : f))
          )
          
          if (onComplete) {
            setTimeout(() => onComplete(), 100)
          }
          
          inFlightIdsRef.current.delete(queuedFile.id)
          return
        }

        // For real errors, clean up metadata
        console.error(`[v0] Upload failed for ${queuedFile.file.name}:`, errorMessage)
        try {
          await deleteDocument(queuedFile.documentId)
        } catch (cleanupError) {
          // Ignore cleanup errors
        }

        setQueuedFiles((prev) =>
          prev.map((f) =>
            f.id === queuedFile.id ? { ...f, status: "failed", error: errorMessage } : f
          )
        )
      } finally {
        inFlightIdsRef.current.delete(queuedFile.id)
      }
    },
    [submittalId, projectId, onComplete]
  )

  // Process queue with single-flight lock
  const processQueue = useCallback(() => {
    // Global lock - prevent concurrent processing
    if (processingLockRef.current) return
    
    // Check pause state
    if (pauseUntilTs > Date.now()) return

    processingLockRef.current = true

    try {
      // Unpause any paused files
      if (pauseUntilTs > 0 && pauseUntilTs <= Date.now()) {
        setQueuedFiles((prev) =>
          prev.map((f) => (f.status === "paused" ? { ...f, status: "queued" } : f))
        )
        setPauseUntilTs(0)
      }

      // Get next queued file
      const nextFile = queuedFiles.find(
        (f) => f.status === "queued" && !inFlightIdsRef.current.has(f.id)
      )

      if (!nextFile) {
        processingLockRef.current = false
        return
      }

      // Check concurrency limit
      const activeCount = inFlightIdsRef.current.size
      if (activeCount >= maxConcurrency) {
        processingLockRef.current = false
        return
      }

      // Start upload
      uploadFile(nextFile).finally(() => {
        processingLockRef.current = false
        // Trigger next iteration
        processQueue()
      })
    } catch (error) {
      processingLockRef.current = false
    }
  }, [queuedFiles, pauseUntilTs, maxConcurrency, uploadFile])

  // Queue watcher
  useEffect(() => {
    if (!didInitRef.current) {
      didInitRef.current = true
      return
    }

    const hasQueuedFiles = queuedFiles.some((f) => f.status === "queued")
    const isPaused = pauseUntilTs > Date.now()
    
    if (hasQueuedFiles && !isPaused && !processingLockRef.current) {
      processQueue()
    }
  }, [queuedFiles, pauseUntilTs, processQueue])

  // Add files with deduplication and pre-generated documentId
  const addFiles = useCallback((files: FileList | File[]) => {
    const fileArray = Array.from(files)
    const newQueuedFiles: QueuedFile[] = []

    for (const file of fileArray) {
      const fingerprint = createFileFingerprint(file)

      // Dedupe check
      if (seenFingerprintsRef.current.has(fingerprint)) {
        continue
      }

      const validation = validateFile(file)
      if (!validation.valid) {
        toast({
          title: "Invalid file",
          description: validation.error,
          variant: "destructive",
        })
        continue
      }

      seenFingerprintsRef.current.add(fingerprint)

      // Pre-generate stable documentId for idempotency
      const documentId = crypto.randomUUID()

      newQueuedFiles.push({
        id: `${Date.now()}-${Math.random().toString(36).substring(7)}`,
        file,
        fingerprint,
        documentId,
        status: "queued",
        attemptCount: 0,
      })
    }

    if (newQueuedFiles.length > 0) {
      setQueuedFiles((prev) => [...prev, ...newQueuedFiles])
    }
  }, [toast])

  // Retry failed file
  const retryFile = useCallback((fileId: string) => {
    setQueuedFiles((prev) =>
      prev.map((f) => {
        if (f.id === fileId) {
          if (f.attemptCount >= MAX_RETRY_ATTEMPTS) {
            toast({
              title: "Max retries reached",
              description: `${f.file.name} has failed ${MAX_RETRY_ATTEMPTS} times. Remove and re-add to try again.`,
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

  // Remove file from queue
  const removeFile = useCallback((fileId: string) => {
    setQueuedFiles((prev) => {
      const file = prev.find((f) => f.id === fileId)
      if (file) {
        seenFingerprintsRef.current.delete(file.fingerprint)
      }
      return prev.filter((f) => f.id !== fileId)
    })
  }, [])

  // Clear completed files
  const clearCompleted = useCallback(() => {
    setQueuedFiles((prev) => {
      const completed = prev.filter((f) => f.status === "success")
      completed.forEach((f) => seenFingerprintsRef.current.delete(f.fingerprint))
      return prev.filter((f) => f.status !== "success")
    })
  }, [])

  // Drag and drop handlers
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

  // Stats
  const stats = {
    total: queuedFiles.length,
    queued: queuedFiles.filter((f) => f.status === "queued" || f.status === "paused").length,
    active: queuedFiles.filter((f) => f.status === "registering" || f.status === "uploading").length,
    success: queuedFiles.filter((f) => f.status === "success").length,
    failed: queuedFiles.filter((f) => f.status === "failed").length,
  }

  const isPaused = pauseUntilTs > Date.now()

  return (
    <div className={cn("space-y-3", className)}>
      {isPaused && (
        <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-amber-800 dark:text-amber-200">
                Rate limited - Queue paused
              </p>
              <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
                {countdown > 0 ? `Resuming in ${countdown}s...` : "Resuming..."}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setPauseUntilTs(0)
                setCountdown(0)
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
            disabled={isPaused}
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
                {(queuedFile.status === "queued" || queuedFile.status === "paused") && (
                  <div className="w-4 h-4 rounded-full border-2 border-gray-300 dark:border-gray-600" />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <p className="font-medium text-gray-900 dark:text-gray-100 truncate">
                  {queuedFile.file.name}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {queuedFile.status === "queued" && "Queued"}
                  {queuedFile.status === "paused" && "Paused"}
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
