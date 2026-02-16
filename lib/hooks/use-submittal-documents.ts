"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { listSubmittalDocuments, deleteDocument } from "@/lib/actions/documents"

export interface DocumentStatus {
  downloading: boolean
  downloadError?: string
  deleting: boolean
  deleteError?: string
}

export interface SubmittalDocument {
  id: string
  original_filename: string
  mime_type: string
  size_bytes: number
  created_at: string
  bucket: string
  path: string
}

export function useSubmittalDocuments(submittalId: string | null) {
  const [documents, setDocuments] = useState<SubmittalDocument[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [statusMap, setStatusMap] = useState<Record<string, DocumentStatus>>({})

  // Keep last successful data to avoid flash-to-empty
  const lastSuccessfulDataRef = useRef<SubmittalDocument[]>([])
  const refreshInFlightRef = useRef(false)
  const pendingRefreshRef = useRef(false)

  // Fetch documents
  const fetchDocuments = useCallback(
    async (isExplicitRefresh = false) => {
      if (!submittalId) {
        setDocuments([])
        lastSuccessfulDataRef.current = []
        return
      }

      // Coalesce refresh calls: if refresh is in flight, mark pending and return
      if (refreshInFlightRef.current) {
        pendingRefreshRef.current = true
        return
      }

      refreshInFlightRef.current = true
      if (isExplicitRefresh) {
        setIsRefreshing(true)
      } else {
        setIsLoading(true)
      }
      setError(null)

      try {
        const result = await listSubmittalDocuments(submittalId)

        if (result.success && result.data) {
          setDocuments(result.data)
          lastSuccessfulDataRef.current = result.data
          setError(null)
        } else {
          setError(result.error || "Failed to load documents")
          // Keep showing last successful data on error
          if (lastSuccessfulDataRef.current.length > 0) {
            setDocuments(lastSuccessfulDataRef.current)
          }
        }
      } catch (err) {
        console.error("[v0] Error fetching documents:", err)
        setError(err instanceof Error ? err.message : "Failed to load documents")
        // Keep showing last successful data
        if (lastSuccessfulDataRef.current.length > 0) {
          setDocuments(lastSuccessfulDataRef.current)
        }
      } finally {
        setIsLoading(false)
        setIsRefreshing(false)
        refreshInFlightRef.current = false

        // If refresh was requested while this one was running, run it now
        if (pendingRefreshRef.current) {
          pendingRefreshRef.current = false
          fetchDocuments(true)
        }
      }
    },
    [submittalId]
  )

  // Initial fetch
  useEffect(() => {
    fetchDocuments()
  }, [fetchDocuments])

  // Explicit refresh (coalesced)
  const refresh = useCallback(() => {
    fetchDocuments(true)
  }, [fetchDocuments])

  // Update status for a specific document
  const updateStatus = useCallback((documentId: string, updates: Partial<DocumentStatus>) => {
    setStatusMap((prev) => ({
      ...prev,
      [documentId]: {
        ...prev[documentId],
        downloading: prev[documentId]?.downloading || false,
        deleting: prev[documentId]?.deleting || false,
        ...updates,
      },
    }))
  }, [])

  // Optimistic delete
  const optimisticDelete = useCallback(
    async (documentId: string) => {
      updateStatus(documentId, { deleting: true, deleteError: undefined })

      const originalDocuments = documents

      try {
        // Optimistically remove from UI
        setDocuments((prev) => prev.filter((doc) => doc.id !== documentId))
        lastSuccessfulDataRef.current = lastSuccessfulDataRef.current.filter((doc) => doc.id !== documentId)

        const result = await deleteDocument(documentId)

        if (!result.success) {
          throw new Error(result.error || "Failed to delete document")
        }

        // Success: remove status entry
        setStatusMap((prev) => {
          const { [documentId]: _, ...rest } = prev
          return rest
        })

        return { success: true }
      } catch (err) {
        console.error("[v0] Error deleting document:", err)
        const errorMessage = err instanceof Error ? err.message : "Failed to delete document"

        // Rollback on failure
        setDocuments(originalDocuments)
        lastSuccessfulDataRef.current = originalDocuments
        updateStatus(documentId, { deleting: false, deleteError: errorMessage })

        return { success: false, error: errorMessage }
      }
    },
    [documents, updateStatus]
  )

  return {
    documents,
    isLoading,
    isRefreshing,
    error,
    statusMap,
    refresh,
    updateStatus,
    optimisticDelete,
  }
}
