"use server"

import { createClient } from "@/lib/supabase/server"

/**
 * Storage Cleanup Tool (Server-Only, Auth-Protected)
 * 
 * Safely deletes orphaned storage objects in batches with rate limit protection.
 * Can only be run by authenticated users within their own organization.
 */

interface CleanupStorageInput {
  submittalId: string
}

interface CleanupStorageResult {
  success: boolean
  message: string
  objectsDeleted?: number
  objectsRemaining?: number
  error?: string
}

const BATCH_SIZE = 50
const BATCH_DELAY_MS = 500

/**
 * Clean up storage objects for a specific submittal
 * Deletes in batches with delays to avoid rate limiting
 */
export async function cleanupSubmittalStorage(
  input: CleanupStorageInput
): Promise<CleanupStorageResult> {
  try {
    const supabase = await createClient()

    // Get authenticated user and verify org membership
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return {
        success: false,
        message: "Authentication required",
        error: "Not authenticated",
      }
    }

    // Get user's organization
    const { data: profile, error: profileError } = await supabase
      .from("user_profiles")
      .select("organization_id")
      .eq("id", user.id)
      .single()

    if (profileError || !profile?.organization_id) {
      return {
        success: false,
        message: "Failed to verify organization membership",
        error: "Organization not found",
      }
    }

    const orgId = profile.organization_id

    // Verify the submittal belongs to user's organization
    const { data: submittal, error: submittalError } = await supabase
      .from("submittals")
      .select("id, organization_id, project_id")
      .eq("id", input.submittalId)
      .eq("organization_id", orgId)
      .single()

    if (submittalError || !submittal) {
      return {
        success: false,
        message: "Submittal not found or access denied",
        error: "Invalid submittal ID",
      }
    }

    // Get all document metadata for this submittal
    const { data: documents, error: docsError } = await supabase
      .from("documents")
      .select("id, path, bucket")
      .eq("submittal_id", input.submittalId)
      .eq("organization_id", orgId)

    if (docsError) {
      return {
        success: false,
        message: "Failed to fetch document metadata",
        error: docsError.message,
      }
    }

    const validPaths = new Set(documents?.map((doc) => doc.path) || [])

    // List all storage objects for this submittal
    const storagePrefix = `org/${orgId}/submittal/${input.submittalId}/`
    const { data: storageObjects, error: listError } = await supabase.storage
      .from("submittal-files")
      .list(storagePrefix, {
        limit: 1000,
        offset: 0,
      })

    if (listError) {
      return {
        success: false,
        message: "Failed to list storage objects",
        error: listError.message,
      }
    }

    // Find orphaned objects (in storage but not in documents table)
    const orphanedObjects = storageObjects?.filter((obj) => {
      const fullPath = `${storagePrefix}${obj.name}`
      return !validPaths.has(fullPath)
    }) || []

    if (orphanedObjects.length === 0) {
      return {
        success: true,
        message: "No orphaned objects found",
        objectsDeleted: 0,
        objectsRemaining: storageObjects?.length || 0,
      }
    }

    // Delete in batches with delays
    let totalDeleted = 0
    let batchIndex = 0

    while (batchIndex * BATCH_SIZE < orphanedObjects.length) {
      const batch = orphanedObjects.slice(
        batchIndex * BATCH_SIZE,
        (batchIndex + 1) * BATCH_SIZE
      )

      const pathsToDelete = batch.map((obj) => `${storagePrefix}${obj.name}`)

      const { error: deleteError } = await supabase.storage
        .from("submittal-files")
        .remove(pathsToDelete)

      if (deleteError) {
        // If rate limited, stop and report progress
        if (deleteError.message?.includes("429") || deleteError.message?.includes("rate")) {
          return {
            success: false,
            message: `Rate limited after deleting ${totalDeleted} objects. Please wait and re-run.`,
            objectsDeleted: totalDeleted,
            objectsRemaining: orphanedObjects.length - totalDeleted,
            error: "Rate limit reached",
          }
        }

        // Other errors
        return {
          success: false,
          message: `Error during batch ${batchIndex + 1}`,
          objectsDeleted: totalDeleted,
          error: deleteError.message,
        }
      }

      totalDeleted += batch.length
      batchIndex++

      // Delay between batches to avoid rate limiting
      if (batchIndex * BATCH_SIZE < orphanedObjects.length) {
        await new Promise((resolve) => setTimeout(resolve, BATCH_DELAY_MS))
      }
    }

    return {
      success: true,
      message: `Successfully deleted ${totalDeleted} orphaned storage objects`,
      objectsDeleted: totalDeleted,
      objectsRemaining: (storageObjects?.length || 0) - totalDeleted,
    }
  } catch (error) {
    console.error("[v0] Storage cleanup error:", error)
    return {
      success: false,
      message: "Unexpected error during cleanup",
      error: error instanceof Error ? error.message : "Unknown error",
    }
  }
}
