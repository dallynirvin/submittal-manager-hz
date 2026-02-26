"use client"

import React, { useReducer, useRef, useCallback, useEffect } from "react"
import { Upload, X, RefreshCw, Check, AlertCircle, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { createBrowserClient } from "@/lib/supabase/client"
import { registerDocument, deleteDocument, linkDocumentToSubmittal } from "@/lib/actions/documents"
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
  documentId: string
  status: UploadStatus
  error?: string
  bucket?: string
  path?: string
  progress?: number
  attemptCount: number
}

interface UploadState {
  files: QueuedFile[]
  isPaused: boolean
  pauseUntil: number
  batchId: number
}

type UploadAction =
  | { type: "ADD_FILES"; files: QueuedFile[]; batchId: number }
  | { type: "REGISTER_START"; fileId: string }
  | { type: "REGISTER_SUCCESS"; fileId: string; bucket: string; path: string }
  | { type: "REGISTER_FAIL"; fileId: string; error: string }
  | { type: "UPLOAD_START"; fileId: string }
  | { type: "UPLOAD_PROGRESS"; fileId: string; progress: number }
  | { type: "UPLOAD_SUCCESS"; fileId: string }
  | { type: "UPLOAD_FAIL"; fileId: string; error: string }
  | { type: "PAUSE"; durationMs: number }
  | { type: "RESUME" }
  | { type: "RETRY"; fileId: string }
  | { type: "REMOVE"; fileId: string }
  | { type: "CLEAR_COMPLETED" }

interface UploadQueueProps {
  context: "submittal" | "bulk"
  /** The project all uploads belong to. Required so documents are project-scoped. */
  projectId: string
  /** When provided, each successfully uploaded file is linked to this submittal. */
  submittalId?: string
  onBatchComplete?: () => void
  /**
   * Called for each file that successfully uploads.
   * Useful in create-mode where there is no submittalId yet — the dialog
   * collects documentIds as "pending attachments" to link after save.
   */
  onDocumentUploaded?: (documentId: string) => void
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
const MAX_RETRY_ATTEMPTS = 2
const CONCURRENCY = { submittal: 2, bulk: 1 }

// ============================================================================
// REDUCER
// ============================================================================

function uploadReducer(state: UploadState, action: UploadAction): UploadState {
  switch (action.type) {
    case "ADD_FILES":
      console.log(`[v0] ADD_FILES batch ${action.batchId}: ${action.files.length} files`)
      return {
        ...state,
        files: [...state.files, ...action.files],
        batchId: action.batchId,
      }

    case "REGISTER_START":
      return {
        ...state,
        files: state.files.map((f) =>
          f.id === action.fileId
            ? { ...f, status: "registering" as const, attemptCount: f.attemptCount + 1 }
            : f
        ),
      }

    case "REGISTER_SUCCESS":
      return {
        ...state,
        files: state.files.map((f) =>
          f.id === action.fileId
            ? { ...f, status: "uploading" as const, bucket: action.bucket, path: action.path }
            : f
        ),
      }

    case "REGISTER_FAIL":
      return {
        ...state,
        files: state.files.map((f) =>
          f.id === action.fileId ? { ...f, status: "failed" as const, error: action.error } : f
        ),
      }

    case "UPLOAD_START":
      return {
        ...state,
        files: state.files.map((f) =>
          f.id === action.fileId ? { ...f, status: "uploading" as const, progress: 0 } : f
        ),
      }

    case "UPLOAD_PROGRESS":
      return {
        ...state,
        files: state.files.map((f) =>
          f.id === action.fileId ? { ...f, progress: action.progress } : f
        ),
      }

    case "UPLOAD_SUCCESS":
      return {
        ...state,
        files: state.files.map((f) =>
          f.id === action.fileId ? { ...f, status: "success" as const, progress: 100 } : f
        ),
      }

    case "UPLOAD_FAIL":
      return {
        ...state,
        files: state.files.map((f) =>
          f.id === action.fileId ? { ...f, status: "failed" as const, error: action.error } : f
        ),
      }

    case "PAUSE":
      return {
        ...state,
        isPaused: true,
        pauseUntil: Date.now() + action.durationMs,
        files: state.files.map((f) =>
          f.status === "queued" || f.status === "registering" || f.status === "uploading"
            ? { ...f, status: "paused" as const }
            : f
        ),
      }

    case "RESUME":
      return {
        ...state,
        isPaused: false,
        pauseUntil: 0,
        files: state.files.map((f) => (f.status === "paused" ? { ...f, status: "queued" as const } : f)),
      }

    case "RETRY":
      return {
        ...state,
        files: state.files.map((f) =>
          f.id === action.fileId && f.attemptCount < MAX_RETRY_ATTEMPTS
            ? { ...f, status: "queued" as const, error: undefined }
            : f
        ),
      }

    case "REMOVE":
      return {
        ...state,
        files: state.files.filter((f) => f.id !== action.fileId),
      }

    case "CLEAR_COMPLETED":
      return {
        ...state,
        files: state.files.filter((f) => f.status !== "success"),
      }

    default:
      return state
  }
}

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
  onBatchComplete,
  onDocumentUploaded,
  className,
}: UploadQueueProps) {
  const { toast } = useToast()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [state, dispatch] = useReducer(uploadReducer, {
    files: [],
    isPaused: false,
    pauseUntil: 0,
    batchId: 0,
  })

  const [isDragging, setIsDragging] = React.useState(false)
  const [isOnline, setIsOnline] = React.useState(() => {
    // Check initial online status
    return typeof navigator !== "undefined" ? navigator.onLine : true
  })
  
  // Single-flight scheduler lock
  const schedulerRunningRef = useRef(false)
  const inFlightIdsRef = useRef<Set<string>>(new Set())
  const seenFingerprintsRef = useRef<Set<string>>(new Set())
  const batchCounterRef = useRef(0)
  const stateRef = useRef(state) // Always points to latest state
  
  // Dev instrumentation
  const registerCallCountRef = useRef(0)
  const listRefreshCountRef = useRef(0)
  const lastInstrumentLogRef = useRef(0)

  const maxConcurrency = CONCURRENCY[context]

  // Keep stateRef fresh on every render
  useEffect(() => {
    stateRef.current = state
  }, [state])

  // Set up online/offline listeners
  useEffect(() => {
    const handleOnline = () => {
      console.log("[v0] Network connection restored")
      setIsOnline(true)
    }
    
    const handleOffline = () => {
      console.log("[v0] Network connection lost")
      setIsOnline(false)
    }

    window.addEventListener("online", handleOnline)
    window.addEventListener("offline", handleOffline)

    return () => {
      window.removeEventListener("online", handleOnline)
      window.removeEventListener("offline", handleOffline)
    }
  }, [])

  // Log instrumentation every 5s in dev
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return

    const interval = setInterval(() => {
      const now = Date.now()
      if (now - lastInstrumentLogRef.current > 5000) {
        console.log("[v0] Upload stats:", {
          registerCalls: registerCallCountRef.current,
          listRefreshes: listRefreshCountRef.current,
          activeUploads: inFlightIdsRef.current.size,
          queuedCount: state.files.filter((f) => f.status === "queued").length,
        })
        registerCallCountRef.current = 0
        listRefreshCountRef.current = 0
        lastInstrumentLogRef.current = now
      }
    }, 5000)

    return () => clearInterval(interval)
  }, [state.files])

  // Validate file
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

  // Upload single file
  const uploadFile = useCallback(
    async (queuedFile: QueuedFile) => {
      console.log(`[v0] uploadFile START: ${queuedFile.file.name}, attempt: ${queuedFile.attemptCount}, status: ${queuedFile.status}`)

      // Check if offline before attempting upload
      if (!isOnline) {
        console.log("[v0] Offline detected, failing upload")
        dispatch({ 
          type: "UPLOAD_FAIL", 
          fileId: queuedFile.id, 
          error: "No internet connection. Please reconnect and try again." 
        })
        return
      }

      // Circuit breaker: max 2 attempts
      if (queuedFile.attemptCount >= MAX_RETRY_ATTEMPTS) {
        console.log(`[v0] Max retries reached for ${queuedFile.file.name}`)
        dispatch({ type: "UPLOAD_FAIL", fileId: queuedFile.id, error: "Max retries reached" })
        return
      }

      const supabase = createBrowserClient()

      try {
        // Step 1: Register (only if not already registered)
        if (!queuedFile.bucket || !queuedFile.path) {
          console.log(`[v0] Registering document: ${queuedFile.file.name}, docId: ${queuedFile.documentId}`)
          dispatch({ type: "REGISTER_START", fileId: queuedFile.id })
          registerCallCountRef.current++

          const registerResult = await registerDocument({
            documentId: queuedFile.documentId,
            original_filename: queuedFile.file.name,
            mime_type: queuedFile.file.type as any,
            size_bytes: queuedFile.file.size,
            project_id: projectId,
          })

          if (!registerResult.success || !registerResult.data) {
            if (registerResult.error === "OFFLINE_OR_NETWORK") {
              console.log("[v0] Network error detected, failing upload with offline message")
              dispatch({ 
                type: "UPLOAD_FAIL", 
                fileId: queuedFile.id, 
                error: (registerResult as any).message || "No internet connection. Please reconnect and try again." 
              })
              return
            }
            
            if (registerResult.error === "RATE_LIMITED") {
              console.log("[v0] Rate limited, pausing queue")
              dispatch({ type: "PAUSE", durationMs: 30000 })
              return
            }
            throw new Error(registerResult.error || "Failed to register document")
          }

          const { bucket, path } = registerResult.data
          console.log(`[v0] Registration success: ${queuedFile.file.name}, path: ${path}`)
          dispatch({ type: "REGISTER_SUCCESS", fileId: queuedFile.id, bucket, path })
          
          // Update queuedFile reference for upload step
          queuedFile.bucket = bucket
          queuedFile.path = path
        } else {
          console.log(`[v0] Skipping registration (already has bucket/path): ${queuedFile.file.name}`)
        }

        // Step 2: Upload
        console.log(`[v0] Starting storage upload: ${queuedFile.file.name}`)
        dispatch({ type: "UPLOAD_START", fileId: queuedFile.id })

        const { error: uploadError } = await supabase.storage
          .from(queuedFile.bucket!)
          .upload(queuedFile.path!, queuedFile.file, {
            contentType: queuedFile.file.type,
            upsert: false,
          })

        if (uploadError) {
          // 409 = file already exists, treat as success
          const errorStr = uploadError.message || JSON.stringify(uploadError)
          const is409 =
            errorStr.includes("409") ||
            errorStr.includes("Duplicate") ||
            errorStr.includes("already exists") ||
            (uploadError as any).statusCode === "409"

          if (is409) {
            console.log(`[v0] Storage 409 (file exists), treating as success: ${queuedFile.file.name}`)
            dispatch({ type: "UPLOAD_SUCCESS", fileId: queuedFile.id })
            if (submittalId) {
              await linkDocumentToSubmittal({ documentId: queuedFile.documentId, submittalId })
            }
            onDocumentUploaded?.(queuedFile.documentId)
            return
          }

          throw new Error(uploadError.message)
        }

        console.log(`[v0] Upload SUCCESS: ${queuedFile.file.name}`)
        dispatch({ type: "UPLOAD_SUCCESS", fileId: queuedFile.id })
        if (submittalId) {
          await linkDocumentToSubmittal({ documentId: queuedFile.documentId, submittalId })
        }
        onDocumentUploaded?.(queuedFile.documentId)
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error)

        // Check 409 in catch
        if (
          errorMessage.includes("409") ||
          errorMessage.includes("Duplicate") ||
          errorMessage.includes("already exists")
        ) {
          console.log(`[v0] Storage 409 caught in catch, treating as success: ${queuedFile.file.name}`)
          dispatch({ type: "UPLOAD_SUCCESS", fileId: queuedFile.id })
          if (submittalId) {
            await linkDocumentToSubmittal({ documentId: queuedFile.documentId, submittalId })
          }
          onDocumentUploaded?.(queuedFile.documentId)
          return
        }

        // Real error: clean up metadata
        console.error(`[v0] Upload FAILED: ${queuedFile.file.name}, error: ${errorMessage}`)
        try {
          await deleteDocument(queuedFile.documentId)
        } catch (cleanupError) {
          // Ignore
        }

        dispatch({ type: "UPLOAD_FAIL", fileId: queuedFile.id, error: errorMessage })
      }
      
      console.log(`[v0] uploadFile END: ${queuedFile.file.name}`)
    },
    [submittalId, projectId, isOnline, onDocumentUploaded]
  )

  // Scheduler: single-flight worker loop using stateRef for latest state
  const startScheduler = useCallback(() => {
    if (schedulerRunningRef.current) {
      console.log("[v0] Scheduler already running, skipping")
      return
    }
    schedulerRunningRef.current = true
    console.log("[v0] Scheduler started")

    const processNext = async () => {
      // Read latest state from ref (not closure)
      const currentState = stateRef.current

      // Stop if paused
      if (currentState.isPaused && Date.now() < currentState.pauseUntil) {
        console.log("[v0] Scheduler paused")
        schedulerRunningRef.current = false
        return
      }

      // Unpause if time expired
      if (currentState.isPaused && Date.now() >= currentState.pauseUntil) {
        console.log("[v0] Pause expired, resuming")
        dispatch({ type: "RESUME" })
      }

      // Get next queued file from LATEST state
      const nextFile = currentState.files.find(
        (f) => f.status === "queued" && !inFlightIdsRef.current.has(f.id)
      )

      if (!nextFile) {
        // No more work
        schedulerRunningRef.current = false
        console.log("[v0] Scheduler stopped - no more queued files")
        
        // Check if batch is complete using LATEST state
        const allDone = currentState.files.every((f) => f.status === "success" || f.status === "failed")
        if (allDone && currentState.files.length > 0 && onBatchComplete) {
          console.log("[v0] Batch complete, calling onBatchComplete")
          setTimeout(() => onBatchComplete(), 100)
        }
        return
      }

      // Check concurrency
      if (inFlightIdsRef.current.size >= maxConcurrency) {
        console.log("[v0] Max concurrency reached, scheduler waiting")
        schedulerRunningRef.current = false
        return
      }

      // Start upload
      console.log(`[v0] Scheduler picking up file: ${nextFile.file.name}, status: ${nextFile.status}`)
      inFlightIdsRef.current.add(nextFile.id)
      await uploadFile(nextFile)
      inFlightIdsRef.current.delete(nextFile.id)

      // Continue loop
      processNext()
    }

    processNext()
  }, [maxConcurrency, uploadFile, onBatchComplete])

  // Trigger scheduler when files are added or resumed
  useEffect(() => {
    const hasQueuedFiles = state.files.some((f) => f.status === "queued")
    const hasInFlightSpace = inFlightIdsRef.current.size < maxConcurrency
    
    if (hasQueuedFiles && !state.isPaused && !schedulerRunningRef.current && hasInFlightSpace) {
      console.log("[v0] Triggering scheduler: queued files exist and not paused")
      startScheduler()
    }
  }, [state.files, state.isPaused, state.batchId, maxConcurrency, startScheduler])

  // Add files with deduplication
  const addFiles = useCallback((files: FileList | File[]) => {
    const fileArray = Array.from(files)
    const newQueuedFiles: QueuedFile[] = []
    
    batchCounterRef.current++
    const batchId = batchCounterRef.current
    
    console.log(`[v0] addFiles called, batch ${batchId}, count: ${fileArray.length}`)

    for (const file of fileArray) {
      const fingerprint = createFileFingerprint(file)

      // Dedupe
      if (seenFingerprintsRef.current.has(fingerprint)) {
        console.log(`[v0] Duplicate file skipped: ${file.name}`)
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

      newQueuedFiles.push({
        id: crypto.randomUUID(),
        file,
        fingerprint,
        documentId: crypto.randomUUID(),
        status: "queued",
        attemptCount: 0,
      })
    }

    if (newQueuedFiles.length > 0) {
      dispatch({ type: "ADD_FILES", files: newQueuedFiles, batchId })
    }
  }, [toast])

  // Retry file
  const retryFile = useCallback((fileId: string) => {
    const file = state.files.find((f) => f.id === fileId)
    if (file && file.attemptCount >= MAX_RETRY_ATTEMPTS) {
      toast({
        title: "Max retries reached",
        description: `Remove and re-add the file to try again.`,
        variant: "destructive",
      })
      return
    }
    dispatch({ type: "RETRY", fileId })
  }, [state.files, toast])

  // Remove file
  const removeFile = useCallback((fileId: string) => {
    const file = state.files.find((f) => f.id === fileId)
    if (file) {
      seenFingerprintsRef.current.delete(file.fingerprint)
    }
    dispatch({ type: "REMOVE", fileId })
  }, [state.files])

  // Clear completed
  const clearCompleted = useCallback(() => {
    state.files
      .filter((f) => f.status === "success")
      .forEach((f) => seenFingerprintsRef.current.delete(f.fingerprint))
    dispatch({ type: "CLEAR_COMPLETED" })
  }, [state.files])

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
    total: state.files.length,
    queued: state.files.filter((f) => f.status === "queued" || f.status === "paused").length,
    active: state.files.filter((f) => f.status === "registering" || f.status === "uploading").length,
    success: state.files.filter((f) => f.status === "success").length,
    failed: state.files.filter((f) => f.status === "failed").length,
  }

  const pauseCountdown = state.isPaused && state.pauseUntil > Date.now()
    ? Math.ceil((state.pauseUntil - Date.now()) / 1000)
    : 0

  return (
    <div className={cn("space-y-3", className)}>
      {/* Offline banner */}
      {!isOnline && (
        <div className="bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800 rounded-lg p-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 flex-shrink-0" />
            <p className="text-sm text-red-800 dark:text-red-200">
              No internet connection. Uploads will resume when you're back online.
            </p>
          </div>
        </div>
      )}

      {state.isPaused && (
        <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-amber-800 dark:text-amber-200">
                Rate limited - Queue paused
              </p>
              <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
                {pauseCountdown > 0 ? `Resuming in ${pauseCountdown}s...` : "Resuming..."}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => dispatch({ type: "RESUME" })}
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
            disabled={state.isPaused}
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

      {state.files.length > 0 && (
        <div className="space-y-2 max-h-60 overflow-y-auto">
          {state.files.map((queuedFile) => (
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
