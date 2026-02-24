"use server"

import { createClient } from "@/lib/supabase/server"
import { z } from "zod"

// ============================================================================
// TYPES & VALIDATION
// ============================================================================

const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
  "text/plain",
] as const

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024

const RegisterDocumentSchema = z.object({
  documentId: z.string().uuid(), // Client-provided for idempotency
  original_filename: z.string().min(1).max(255),
  mime_type: z.enum(ALLOWED_MIME_TYPES as any),
  size_bytes: z.number().int().positive().max(MAX_FILE_SIZE_BYTES),
  project_id: z.string().uuid().optional().nullable(),
})

const LinkDocumentToSubmittalSchema = z.object({
  documentId: z.string().uuid(),
  submittalId: z.string().uuid(),
})

type RegisterDocumentInput = z.infer<typeof RegisterDocumentSchema>

const GetSignedUrlSchema = z.object({
  document_id: z.string().uuid(),
  expires_in: z.number().int().positive().max(3600).optional(),
})

type GetSignedUrlInput = z.infer<typeof GetSignedUrlSchema>

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function isRateLimitError(error: any): boolean {
  const message = error?.message || String(error)
  return (
    message.includes("Too Many Requests") ||
    message.includes("429") ||
    message.includes("rate limit") ||
    message.includes("Unexpected token 'T'")
  )
}

/**
 * Detect if error is a network/offline error
 */
function isNetworkError(error: any): boolean {
  const message = String(error?.message || error || "")
  return (
    message.includes("Failed to fetch") ||
    message.includes("NetworkError") ||
    message.includes("Load failed") ||
    message.includes("Network request failed") ||
    (error?.status === 0 && message.includes("fetch"))
  )
}

// Simple in-memory cache for auth within same action invocation
const authCacheMap = new Map<string, { userId: string; organizationId: string; expiresAt: number }>()

async function getCurrentUserOrganization(): Promise<{ userId: string; organizationId: string }> {
  const supabase = await createClient()

  // Single auth call with minimal error handling
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) {
    if (isRateLimitError(userError)) {
      throw new Error("RATE_LIMITED")
    }
    throw new Error("User not authenticated")
  }

  // Check cache
  const cached = authCacheMap.get(user.id)
  if (cached && cached.expiresAt > Date.now()) {
    return { userId: cached.userId, organizationId: cached.organizationId }
  }

  // Fetch profile
  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("organization_id")
    .eq("id", user.id)
    .single()

  if (profileError || !profile?.organization_id) {
    if (isRateLimitError(profileError)) {
      throw new Error("RATE_LIMITED")
    }
    throw new Error("User organization not found")
  }

  // Cache for 5 minutes
  authCacheMap.set(user.id, {
    userId: user.id,
    organizationId: profile.organization_id,
    expiresAt: Date.now() + 300000,
  })

  return { userId: user.id, organizationId: profile.organization_id }
}

function sanitizeFilename(filename: string): string {
  return filename
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 200)
}

function generateStoragePath(
  organizationId: string,
  documentId: string,
  originalFilename: string,
  projectId?: string | null,
): string {
  const sanitized = sanitizeFilename(originalFilename)

  if (projectId) {
    return `org/${organizationId}/project/${projectId}/${documentId}/${sanitized}`
  }

  return `org/${organizationId}/misc/${documentId}/${sanitized}`
}

// ============================================================================
// PUBLIC SERVER ACTIONS
// ============================================================================

export async function registerDocument(input: RegisterDocumentInput) {
  try {
    const validated = RegisterDocumentSchema.parse(input)

    // Get auth (single call, cached)
    const { userId, organizationId } = await getCurrentUserOrganization()

    const supabase = await createClient()
    const storagePath = generateStoragePath(
      organizationId,
      validated.documentId,
      validated.original_filename,
      validated.project_id,
    )

    // Idempotent insert: use provided documentId and wrap in try-catch for fetch-level 409s
    let document = null
    let insertError = null

    try {
      const result = await supabase
        .from("documents")
        .insert({
          id: validated.documentId,
          organization_id: organizationId,
          project_id: validated.project_id ?? null,
          bucket: "submittal-files",
          path: storagePath,
          original_filename: validated.original_filename,
          mime_type: validated.mime_type,
          size_bytes: validated.size_bytes,
          created_by: userId,
        })
        .select()
        .maybeSingle()

      document = result.data
      insertError = result.error
    } catch (fetchError: any) {
      // Catch 409 status code from fetch before it propagates
      const errorMessage = fetchError?.message || String(fetchError)
      if (
        errorMessage.includes("409") ||
        errorMessage.includes("23505") ||
        errorMessage.includes("duplicate key")
      ) {
        insertError = { code: "23505", message: errorMessage }
      } else {
        throw fetchError
      }
    }

    // If conflict (23505 unique violation), fetch and return existing row
    if (
      insertError?.code === "23505" ||
      insertError?.message?.includes("duplicate key") ||
      insertError?.message?.includes("23505") ||
      insertError?.message?.includes("409")
    ) {
      console.log(`[v0] Document ${validated.documentId} conflict detected, fetching existing`)

      const { data: existing, error: fetchError } = await supabase
        .from("documents")
        .select("id, bucket, path, organization_id")
        .eq("id", validated.documentId)
        .maybeSingle()

      if (existing && existing.organization_id === organizationId) {
        return {
          success: true,
          data: {
            documentId: existing.id,
            bucket: existing.bucket,
            path: existing.path,
            organizationId,
          },
        }
      }

      console.error("[v0] Conflict but doc not found:", { fetchError, existing })
      throw new Error("Document conflict - unable to retrieve existing document")
    }

    if (insertError) {
      if (isRateLimitError(insertError)) {
        throw new Error("RATE_LIMITED")
      }
      throw new Error(`Failed to register document: ${insertError.message}`)
    }

    if (!document) {
      throw new Error("Document was not created")
    }

    return {
      success: true,
      data: {
        documentId: document.id,
        bucket: document.bucket,
        path: document.path,
        organizationId,
      },
    }
  } catch (error) {
    // Detect network errors
    if (isNetworkError(error)) {
      return {
        success: false,
        error: "OFFLINE_OR_NETWORK",
        message: "No internet connection. Please check your connection and try again.",
      }
    }

    // Detect rate limit errors
    if (error instanceof Error && (error.message.includes("RATE_LIMITED") || isRateLimitError(error))) {
      return {
        success: false,
        error: "RATE_LIMITED",
        retryAfterMs: 30000,
      }
    }

    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to register document",
    }
  }
}

export async function getSignedDownloadUrl(input: GetSignedUrlInput) {
  try {
    const validated = GetSignedUrlSchema.parse(input)
    const expiresIn = validated.expires_in || 300

    const supabase = await createClient()

    const { data: document, error: fetchError } = await supabase
      .from("documents")
      .select("*")
      .eq("id", validated.document_id)
      .single()

    if (fetchError) {
      throw new Error("Document not found or access denied")
    }

    // Generate signed URL WITH download: true to force download
    const { data: signedUrlData, error: signedUrlError } = await supabase.storage
      .from(document.bucket)
      .createSignedUrl(document.path, expiresIn, {
        download: true,
      })

    if (signedUrlError || !signedUrlData) {
      throw new Error("Failed to generate download URL")
    }

    return {
      success: true,
      data: {
        url: signedUrlData.signedUrl,
        expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
        original_filename: document.original_filename,
        mime_type: document.mime_type,
        size_bytes: document.size_bytes,
      },
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to generate download URL",
    }
  }
}

export async function getSignedPreviewUrl(input: GetSignedUrlInput) {
  try {
    const validated = GetSignedUrlSchema.parse(input)
    const expiresIn = validated.expires_in || 300

    const supabase = await createClient()

    const { data: document, error: fetchError } = await supabase
      .from("documents")
      .select("*")
      .eq("id", validated.document_id)
      .single()

    if (fetchError) {
      throw new Error("Document not found or access denied")
    }

    // Generate signed URL WITHOUT download: true to allow inline display
    const { data: signedUrlData, error: signedUrlError } = await supabase.storage
      .from(document.bucket)
      .createSignedUrl(document.path, expiresIn)

    if (signedUrlError || !signedUrlData) {
      throw new Error("Failed to generate preview URL")
    }

    return {
      success: true,
      data: {
        url: signedUrlData.signedUrl,
        expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
        original_filename: document.original_filename,
        mime_type: document.mime_type,
        size_bytes: document.size_bytes,
      },
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to generate preview URL",
    }
  }
}

export async function getSignedOpenUrl(input: GetSignedUrlInput) {
  try {
    const validated = GetSignedUrlSchema.parse(input)
    const expiresIn = validated.expires_in || 300

    const supabase = await createClient()

    const { data: document, error: fetchError } = await supabase
      .from("documents")
      .select("*")
      .eq("id", validated.document_id)
      .single()

    if (fetchError) {
      throw new Error("Document not found or access denied")
    }

    // Generate signed URL WITHOUT download: true for opening with default app
    const { data: signedUrlData, error: signedUrlError } = await supabase.storage
      .from(document.bucket)
      .createSignedUrl(document.path, expiresIn)

    if (signedUrlError || !signedUrlData) {
      throw new Error("Failed to generate open URL")
    }

    return {
      success: true,
      data: {
        url: signedUrlData.signedUrl,
        expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
        original_filename: document.original_filename,
        mime_type: document.mime_type,
        size_bytes: document.size_bytes,
      },
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to generate open URL",
    }
  }
}

export async function listSubmittalDocuments(submittalId: string) {
  try {
    if (!submittalId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(submittalId)) {
      throw new Error("Invalid submittal ID")
    }

    const supabase = await createClient()

    // Query through the join table so a document can belong to many submittals
    const { data: links, error: linksError } = await supabase
      .from("document_submittals")
      .select("document_id")
      .eq("submittal_id", submittalId)

    if (linksError) {
      throw new Error("Failed to list document links")
    }

    if (!links || links.length === 0) {
      return { success: true, data: [] }
    }

    const documentIds = links.map((l) => l.document_id)

    const { data: documents, error: fetchError } = await supabase
      .from("documents")
      .select("*")
      .in("id", documentIds)
      .order("created_at", { ascending: false })

    if (fetchError) {
      throw new Error("Failed to fetch documents")
    }

    return {
      success: true,
      data: documents || [],
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to list documents",
    }
  }
}

export async function linkDocumentToSubmittal(input: { documentId: string; submittalId: string }) {
  try {
    const validated = LinkDocumentToSubmittalSchema.parse(input)
    const { userId } = await getCurrentUserOrganization()
    const supabase = await createClient()

    const { error } = await supabase.from("document_submittals").insert({
      document_id: validated.documentId,
      submittal_id: validated.submittalId,
      created_by: userId,
    })

    // 23505 = unique_violation — already linked, treat as success
    if (error && error.code !== "23505") {
      throw new Error(`Failed to link document to submittal: ${error.message}`)
    }

    return { success: true }
  } catch (error: any) {
    if (error?.code === "23505" || String(error?.message).includes("duplicate key")) {
      return { success: true }
    }
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to link document to submittal",
    }
  }
}

export async function listProjectDocuments(projectId: string) {
  try {
    if (!projectId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(projectId)) {
      throw new Error("Invalid project ID")
    }

    const supabase = await createClient()

    const { data: documents, error: fetchError } = await supabase
      .from("documents")
      .select("*")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false })

    if (fetchError) {
      throw new Error("Failed to list project documents")
    }

    return {
      success: true,
      data: documents || [],
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to list project documents",
    }
  }
}

export async function deleteDocument(documentId: string) {
  try {
    if (!documentId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(documentId)) {
      throw new Error("Invalid document ID")
    }

    const supabase = await createClient()

    const { data: document, error: fetchError } = await supabase
      .from("documents")
      .select("bucket, path")
      .eq("id", documentId)
      .single()

    if (fetchError) {
      throw new Error("Document not found or access denied")
    }

    // Delete storage first, then metadata (opposite order to avoid orphans)
    const { error: storageError } = await supabase.storage.from(document.bucket).remove([document.path])

    if (storageError) {
      console.error("[v0] Storage deletion warning:", storageError)
    }

    const { error: deleteError } = await supabase.from("documents").delete().eq("id", documentId)

    if (deleteError) {
      throw new Error("Failed to delete document")
    }

    return {
      success: true,
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to delete document",
    }
  }
}
