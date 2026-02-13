"use server"

import { createClient } from "@/lib/supabase/server"
import { z } from "zod"

// ============================================================================
// TYPES & VALIDATION
// ============================================================================

// Allowed MIME types for document uploads
const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // .docx
  "application/msword", // .doc
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", // .xlsx
  "application/vnd.ms-excel", // .xls
  "text/csv",
  "text/plain",
] as const

// Maximum file size: 50MB
const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024

// Validation schema for document registration
const RegisterDocumentSchema = z.object({
  original_filename: z.string().min(1).max(255),
  mime_type: z.enum(ALLOWED_MIME_TYPES as any),
  size_bytes: z.number().int().positive().max(MAX_FILE_SIZE_BYTES),
  project_id: z.string().uuid().optional().nullable(),
  submittal_id: z.string().uuid().optional().nullable(),
})

type RegisterDocumentInput = z.infer<typeof RegisterDocumentSchema>

// Validation schema for signed URL generation
const GetSignedUrlSchema = z.object({
  document_id: z.string().uuid(),
  expires_in: z.number().int().positive().max(3600).optional(), // max 1 hour
})

type GetSignedUrlInput = z.infer<typeof GetSignedUrlSchema>

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Detect if error is a 429 rate limit
 */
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
 * Get the current user's organization ID with exponential backoff for 429 errors
 * @returns userId and organizationId or throws error if not found
 */
async function getCurrentUserOrganization(): Promise<{ userId: string; organizationId: string }> {
  const maxRetries = 3
  let attempt = 0

  while (attempt < maxRetries) {
    try {
      const supabase = await createClient()

      // Get current user
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser()

      if (userError) {
        // Check for rate limit error
        if (isRateLimitError(userError)) {
          const backoffMs = Math.pow(2, attempt) * 1000 // 1s, 2s, 4s
          console.log(`[v0] Auth rate limited, waiting ${backoffMs}ms before retry ${attempt + 1}/${maxRetries}`)
          await new Promise((resolve) => setTimeout(resolve, backoffMs))
          attempt++
          continue
        }
        console.error("[v0] Auth error:", userError.message)
        throw new Error("Rate limited. Please wait a moment and try again.")
      }

      if (!user) {
        console.error("[v0] No authenticated user found")
        throw new Error("User not authenticated")
      }

      // Get user's organization from user_profiles
      const { data: profile, error: profileError } = await supabase
        .from("user_profiles")
        .select("organization_id")
        .eq("id", user.id)
        .single()

      if (profileError) {
        // Check for rate limit error
        if (isRateLimitError(profileError)) {
          const backoffMs = Math.pow(2, attempt) * 1000
          console.log(`[v0] Profile rate limited, waiting ${backoffMs}ms before retry ${attempt + 1}/${maxRetries}`)
          await new Promise((resolve) => setTimeout(resolve, backoffMs))
          attempt++
          continue
        }
        console.error("[v0] Profile query error:", profileError.message)
        throw new Error(`Failed to load user profile: ${profileError.message}`)
      }

      if (!profile?.organization_id) {
        console.error("[v0] User has no organization assigned")
        throw new Error("User organization not found")
      }

      return { userId: user.id, organizationId: profile.organization_id }
    } catch (error) {
      // If it's a rate limit error and we haven't exhausted retries, continue loop
      if (isRateLimitError(error) && attempt < maxRetries - 1) {
        const backoffMs = Math.pow(2, attempt) * 1000
        console.log(`[v0] Rate limited (catch), waiting ${backoffMs}ms before retry ${attempt + 1}/${maxRetries}`)
        await new Promise((resolve) => setTimeout(resolve, backoffMs))
        attempt++
        continue
      }
      // Otherwise, rethrow
      throw error
    }
  }

  throw new Error("Rate limited after multiple retries. Please wait before uploading.")
}

/**
 * Sanitize filename for storage path
 * Removes special characters and normalizes spaces
 */
function sanitizeFilename(filename: string): string {
  return filename
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Remove diacritics
    .replace(/[^a-zA-Z0-9._-]/g, "_") // Replace special chars with underscore
    .replace(/_+/g, "_") // Collapse multiple underscores
    .slice(0, 200) // Limit length
}

/**
 * Generate storage path for a document
 * Format: org/{orgId}/submittal/{submittalId}/{documentId}/{filename}
 * Or: org/{orgId}/misc/{documentId}/{filename}
 */
function generateStoragePath(
  organizationId: string,
  documentId: string,
  originalFilename: string,
  submittalId?: string | null,
): string {
  const sanitized = sanitizeFilename(originalFilename)

  if (submittalId) {
    return `org/${organizationId}/submittal/${submittalId}/${documentId}/${sanitized}`
  }

  return `org/${organizationId}/misc/${documentId}/${sanitized}`
}

// ============================================================================
// PUBLIC SERVER ACTIONS
// ============================================================================

/**
 * Register a new document upload
 *
 * This action creates a metadata record in the documents table and returns
 * the information needed by the client to upload the file to Supabase Storage.
 *
 * @param input - Document metadata (filename, MIME type, size, optional associations)
 * @returns Document ID, bucket, and path for upload
 */
export async function registerDocument(input: RegisterDocumentInput) {
  try {
    // Validate input
    const validated = RegisterDocumentSchema.parse(input)

    // Get current user and organization with rate limit handling
    const { userId, organizationId } = await getCurrentUserOrganization()

    // Create Supabase client
    const supabase = await createClient()

    // Generate document ID and storage path
    const documentId = crypto.randomUUID()
    const storagePath = generateStoragePath(
      organizationId,
      documentId,
      validated.original_filename,
      validated.submittal_id,
    )

    console.log(`[v0] registerDocument called for: ${validated.original_filename}`)

    // Insert document record
    const { data: document, error: insertError } = await supabase
      .from("documents")
      .insert({
        id: documentId,
        organization_id: organizationId,
        project_id: validated.project_id,
        submittal_id: validated.submittal_id,
        bucket: "submittal-files",
        path: storagePath,
        original_filename: validated.original_filename,
        mime_type: validated.mime_type,
        size_bytes: validated.size_bytes,
        created_by: userId,
      })
      .select()
      .single()

    if (insertError) {
      // Check for rate limit on insert
      if (isRateLimitError(insertError)) {
        throw new Error("RATE_LIMITED")
      }
      console.error("[v0] Document registration error:", insertError)
      throw new Error(`Failed to register document: ${insertError.message}`)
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
    // Detect rate limit errors and return special code
    if (error instanceof Error && (error.message.includes("RATE_LIMITED") || isRateLimitError(error))) {
      console.log("[v0] Rate limit detected in registerDocument")
      return {
        success: false,
        error: "RATE_LIMITED",
        retryAfterMs: 60000,
      }
    }

    console.error("[v0] registerDocument error:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to register document",
    }
  }
}

/**
 * Generate a signed download URL for a document
 *
 * This action fetches the document metadata (enforcing RLS), then generates
 * a short-lived signed URL that the client can use to download the file.
 *
 * @param input - Document ID and optional expiry time
 * @returns Signed URL with metadata
 */
export async function getSignedDownloadUrl(input: GetSignedUrlInput) {
  try {
    // Validate input
    const validated = GetSignedUrlSchema.parse(input)
    const expiresIn = validated.expires_in || 300 // Default: 5 minutes

    // Create Supabase client
    const supabase = await createClient()

    // Fetch document record (RLS ensures user is in same org)
    const { data: document, error: fetchError } = await supabase
      .from("documents")
      .select("*")
      .eq("id", validated.document_id)
      .single()

    if (fetchError) {
      console.error("[v0] Document fetch error:", fetchError)
      throw new Error("Document not found or access denied")
    }

    // Generate signed URL for download
    const { data: signedUrlData, error: signedUrlError } = await supabase.storage
      .from(document.bucket)
      .createSignedUrl(document.path, expiresIn, {
        download: true, // Force download instead of inline display
      })

    if (signedUrlError || !signedUrlData) {
      console.error("[v0] Signed URL generation error:", signedUrlError)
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
    console.error("[v0] getSignedDownloadUrl error:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to generate download URL",
    }
  }
}

/**
 * List documents for a submittal
 *
 * @param submittalId - Submittal ID to filter by
 * @returns List of documents with metadata
 */
export async function listSubmittalDocuments(submittalId: string) {
  try {
    // Validate submittal ID
    if (!submittalId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(submittalId)) {
      throw new Error("Invalid submittal ID")
    }

    // Create Supabase client
    const supabase = await createClient()

    // Fetch documents (RLS ensures org scoping)
    const { data: documents, error: fetchError } = await supabase
      .from("documents")
      .select("*")
      .eq("submittal_id", submittalId)
      .order("created_at", { ascending: false })

    if (fetchError) {
      console.error("[v0] List documents error:", fetchError)
      throw new Error("Failed to list documents")
    }

    return {
      success: true,
      data: documents || [],
    }
  } catch (error) {
    console.error("[v0] listSubmittalDocuments error:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to list documents",
    }
  }
}

/**
 * Delete a document
 *
 * This action deletes both the metadata record and the file from storage.
 *
 * @param documentId - Document ID to delete
 * @returns Success status
 */
export async function deleteDocument(documentId: string) {
  try {
    // Validate document ID
    if (!documentId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(documentId)) {
      throw new Error("Invalid document ID")
    }

    // Create Supabase client
    const supabase = await createClient()

    // Fetch document to get storage path (RLS ensures org scoping)
    const { data: document, error: fetchError } = await supabase
      .from("documents")
      .select("bucket, path")
      .eq("id", documentId)
      .single()

    if (fetchError) {
      console.error("[v0] Document fetch error:", fetchError)
      throw new Error("Document not found or access denied")
    }

    // Delete file from storage
    const { error: storageError } = await supabase.storage.from(document.bucket).remove([document.path])

    if (storageError) {
      console.error("[v0] Storage deletion error:", storageError)
      // Continue with metadata deletion even if storage fails
    }

    // Delete metadata record
    const { error: deleteError } = await supabase.from("documents").delete().eq("id", documentId)

    if (deleteError) {
      console.error("[v0] Document deletion error:", deleteError)
      throw new Error("Failed to delete document")
    }

    return {
      success: true,
    }
  } catch (error) {
    console.error("[v0] deleteDocument error:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to delete document",
    }
  }
}
