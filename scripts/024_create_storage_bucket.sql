-- Migration 024: Create Supabase Storage Bucket for Documents
--
-- OBJECTIVE:
-- Set up a private Supabase Storage bucket for document files.
-- Configure storage policies for organization-scoped access.
--
-- BUCKET CONFIGURATION:
-- - Name: "submittal-files"
-- - Public: false (private bucket, requires signed URLs)
-- - File size limit: 50MB (configurable via Supabase dashboard)
-- - Allowed MIME types: enforced in application layer
--
-- SECURITY:
-- - Storage policies mirror the documents table RLS
-- - Only authenticated users can upload to their org's path
-- - Only authenticated users can read from their org's path
-- - Uses organization_id from user_profiles for scoping

-- ============================================================================
-- STEP 1: Create the storage bucket
-- ============================================================================

-- Insert bucket configuration into storage.buckets
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'submittal-files',
  'submittal-files',
  false,  -- Private bucket (not publicly accessible)
  52428800,  -- 50MB file size limit
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',  -- .docx
    'application/msword',  -- .doc
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',  -- .xlsx
    'application/vnd.ms-excel',  -- .xls
    'text/csv',
    'text/plain'
  ]::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'text/csv',
    'text/plain'
  ]::text[];

-- ============================================================================
-- STEP 2: Create storage policies for upload (INSERT)
-- ============================================================================

-- Policy: Allow authenticated users to upload files to their organization's folder
CREATE POLICY "documents_upload_org_scoped"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'submittal-files'
  AND (storage.foldername(name))[1] = 'org'
  AND (storage.foldername(name))[2] = (
    SELECT organization_id::text 
    FROM public.user_profiles 
    WHERE id = auth.uid()
  )
);

-- ============================================================================
-- STEP 3: Create storage policies for read (SELECT)
-- ============================================================================

-- Policy: Allow authenticated users to read files from their organization's folder
CREATE POLICY "documents_read_org_scoped"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'submittal-files'
  AND (storage.foldername(name))[1] = 'org'
  AND (storage.foldername(name))[2] = (
    SELECT organization_id::text 
    FROM public.user_profiles 
    WHERE id = auth.uid()
  )
);

-- ============================================================================
-- STEP 4: Create storage policies for update (UPDATE)
-- ============================================================================

-- Policy: Allow authenticated users to update files in their organization's folder
CREATE POLICY "documents_update_org_scoped"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'submittal-files'
  AND (storage.foldername(name))[1] = 'org'
  AND (storage.foldername(name))[2] = (
    SELECT organization_id::text 
    FROM public.user_profiles 
    WHERE id = auth.uid()
  )
)
WITH CHECK (
  bucket_id = 'submittal-files'
  AND (storage.foldername(name))[1] = 'org'
  AND (storage.foldername(name))[2] = (
    SELECT organization_id::text 
    FROM public.user_profiles 
    WHERE id = auth.uid()
  )
);

-- ============================================================================
-- STEP 5: Create storage policies for delete (DELETE)
-- ============================================================================

-- Policy: Allow authenticated users to delete files from their organization's folder
CREATE POLICY "documents_delete_org_scoped"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'submittal-files'
  AND (storage.foldername(name))[1] = 'org'
  AND (storage.foldername(name))[2] = (
    SELECT organization_id::text 
    FROM public.user_profiles 
    WHERE id = auth.uid()
  )
);

-- ============================================================================
-- VERIFICATION QUERIES
-- ============================================================================

-- Verify bucket exists and is configured correctly:
-- SELECT id, name, public, file_size_limit, allowed_mime_types 
-- FROM storage.buckets 
-- WHERE id = 'submittal-files';

-- Verify storage policies:
-- SELECT policyname, definition 
-- FROM pg_policies 
-- WHERE schemaname = 'storage' AND tablename = 'objects';

-- ============================================================================
-- PATH CONVENTION DOCUMENTATION
-- ============================================================================

-- Files should be stored using this path structure:
-- org/{organization_id}/submittal/{submittal_id}/{document_id}/{sanitized_filename}
-- 
-- Examples:
-- - org/550e8400-e29b-41d4-a716-446655440000/submittal/123e4567-e89b-12d3-a456-426614174000/789f0123-e45b-67c8-d901-234567890abc/drawing_rev_a.pdf
-- - org/550e8400-e29b-41d4-a716-446655440000/misc/789f0123-e45b-67c8-d901-234567890abc/project_spec.docx
--
-- The organization_id in the path MUST match the user's organization_id in user_profiles
-- This is enforced by the storage policies above

-- ============================================================================
-- MIGRATION COMPLETE
-- ============================================================================

-- Summary:
-- ✓ Created "submittal-files" storage bucket (private)
-- ✓ Set file size limit to 50MB
-- ✓ Configured allowed MIME types (PDF, DOCX, DOC, XLSX, XLS, CSV, TXT)
-- ✓ Created 4 storage policies (INSERT/SELECT/UPDATE/DELETE)
-- ✓ All policies enforce organization-scoped access via path structure
--
-- Security features:
-- - Bucket is private (not publicly accessible)
-- - All operations require authentication
-- - Path structure enforces organization isolation
-- - Policies check that path starts with org/{user's_org_id}/
-- - No cross-organization access possible
--
-- Next steps:
-- 1. Implement server actions for document registration
-- 2. Implement server actions for signed URL generation
-- 3. Create frontend components for file upload/download (future)
