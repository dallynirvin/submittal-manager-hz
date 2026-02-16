"use server"

import { createClient } from "@/lib/supabase/server"
import { z } from "zod"

const PreviewTextSchema = z.object({
  document_id: z.string().uuid(),
  maxBytes: z.number().int().positive().max(512000).optional(), // Max 500KB
})

type PreviewTextInput = z.infer<typeof PreviewTextSchema>

const MAX_PREVIEW_BYTES = 200000 // 200KB default

/**
 * Safely fetch text content from a document for preview
 * Server-side only to avoid exposing storage URLs directly
 */
export async function getPreviewText(input: PreviewTextInput) {
  try {
    const validated = PreviewTextSchema.parse(input)
    const maxBytes = validated.maxBytes || MAX_PREVIEW_BYTES

    const supabase = await createClient()

    // Get user auth
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (userError || !user) {
      return { success: false, error: "User not authenticated" }
    }

    // Get document metadata and verify access
    const { data: document, error: docError } = await supabase
      .from("documents")
      .select("id, bucket, path, mime_type, size_bytes, organization_id")
      .eq("id", validated.document_id)
      .single()

    if (docError || !document) {
      return { success: false, error: "Document not found" }
    }

    // Verify user has access to this organization
    const { data: profile } = await supabase
      .from("user_profiles")
      .select("organization_id")
      .eq("id", user.id)
      .single()

    if (!profile || profile.organization_id !== document.organization_id) {
      return { success: false, error: "Access denied" }
    }

    // Only allow text types
    if (document.mime_type !== "text/plain" && document.mime_type !== "text/csv") {
      return { success: false, error: "Document is not a text type" }
    }

    // Download file content from storage
    const { data: blob, error: downloadError } = await supabase.storage
      .from(document.bucket)
      .download(document.path)

    if (downloadError || !blob) {
      console.error("[v0] Error downloading file for preview:", downloadError)
      return { success: false, error: "Failed to download file" }
    }

    // Read as text, limiting to maxBytes
    const arrayBuffer = await blob.arrayBuffer()
    const bytesToRead = Math.min(arrayBuffer.byteLength, maxBytes)
    const limitedBuffer = arrayBuffer.slice(0, bytesToRead)
    const textDecoder = new TextDecoder("utf-8", { fatal: false })
    const text = textDecoder.decode(limitedBuffer)

    const isTruncated = arrayBuffer.byteLength > maxBytes

    return {
      success: true,
      data: {
        text,
        isTruncated,
        originalSize: document.size_bytes,
        previewSize: bytesToRead,
      },
    }
  } catch (error) {
    console.error("[v0] Error in getPreviewText:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to preview text",
    }
  }
}
