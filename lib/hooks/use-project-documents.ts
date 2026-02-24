"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { listProjectDocuments, deleteDocument } from "@/lib/actions/documents"

export interface ProjectDocument {
  id: string
  original_filename: string
  mime_type: string
  size_bytes: number
  created_at: string
  bucket: string
  path: string
  submittal_id?: string | null
  project_id?: string | null
}

export interface DocumentStatus {
  downloading: boolean
  downloadError?: string
  deleting: boolean
  deleteError?: string
}

export function useProjectDocuments(projectId: string | null) {
  const [documents, setDocuments] = useState<ProjectDocument[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [statusMap, setStatusMap] = useState<Record<string, DocumentStatus>>({})

  // Keep last successful data to avoid flash-to-empty on error
  const lastSuccessfulDataRef = useRef<ProjectDocument[]>([])
  const refreshInFlightRef = useRef(false)
  const pendingRefreshRef = useRef(false)

  const fetchDocuments = useCallback(
    async (isExplicitRefresh = false) => {
      if (!projectId) {
        setDocuments([])
        lastSuccessfulDataRef.current = []
        return
      }

      // Coalesce: if a refresh is already running, mark pending and bail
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
        const result = await listProjectDocuments(projectId)

        if (result.success && result.data) {
          setDocuments(result.data)
          lastSuccessfulDataRef.current = result.data
          setError(null)
        } else {
          setError(result.error || "Failed to load documents")
          if (lastSuccessfulDataRef.current.length > 0) {
            setDocuments(lastSuccessfulDataRef.current)
          }
        }
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Failed to load documents"
        setError(errorMessage)
        if (lastSuccessfulDataRef.current.length > 0) {
          setDocuments(lastSuccessfulDataRef.current)
        }
      } finally {
        setIsLoading(false)
        setIsRefreshing(false)
        refreshInFlightRef.current = false

        if (pendingRefreshRef.current) {
          pendingRefreshRef.current = false
          fetchDocuments(true)
        }
      }
    },
    [projectId]
  )

  useEffect(() => {
    fetchDocuments()
  }, [fetchDocuments])

  const refresh = useCallback(() => {
    fetchDocuments(true)
  }, [fetchDocuments])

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

  const optimisticDelete = useCallback(
    async (documentId: string) => {
      updateStatus(documentId, { deleting: true, deleteError: undefined })
      const originalDocuments = documents

      try {
        setDocuments((prev) => prev.filter((doc) => doc.id !== documentId))
        lastSuccessfulDataRef.current = lastSuccessfulDataRef.current.filter((doc) => doc.id !== documentId)

        const result = await deleteDocument(documentId)

        if (!result.success) {
          throw new Error(result.error || "Failed to delete document")
        }

        setStatusMap((prev) => {
          const { [documentId]: _, ...rest } = prev
          return rest
        })

        return { success: true }
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Failed to delete document"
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
