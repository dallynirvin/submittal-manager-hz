-- Migration 023: Create Documents Table for File Storage Metadata
--
-- OBJECTIVE:
-- Create a metadata table to track all uploaded files in Supabase Storage.
-- Enable organization-scoped access with RLS policies.
-- Support optional associations with projects and submittals.
--
-- BUCKET CONVENTION:
-- - Bucket name: "submittal-files" (private, not public)
-- - Path format: org/{orgId}/submittal/{submittalId}/{documentId}/{sanitizedFilename}
-- - Or for misc files: org/{orgId}/misc/{documentId}/{sanitizedFilename}
--
-- SECURITY:
-- - RLS enabled with organization-scoped policies
-- - Only authenticated users from the same organization can access documents
-- - Uses is_org_member() helper function for consistent org checks

-- ============================================================================
-- STEP 1: Create documents table
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.documents (
  -- Primary identifier
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Organization scoping (REQUIRED)
  organization_id uuid NOT NULL,
  
  -- Optional associations
  project_id uuid NULL REFERENCES public.projects(id) ON DELETE SET NULL,
  submittal_id uuid NULL REFERENCES public.submittals(id) ON DELETE SET NULL,
  
  -- Storage location
  bucket text NOT NULL DEFAULT 'submittal-files',
  path text NOT NULL,
  
  -- File metadata
  original_filename text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
  
  -- Audit fields
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  
  -- Foreign key constraint for organization
  CONSTRAINT fk_documents_organization 
    FOREIGN KEY (organization_id) 
    REFERENCES public.organizations(id) 
    ON DELETE CASCADE,
    
  -- Foreign key constraint for created_by
  CONSTRAINT fk_documents_created_by 
    FOREIGN KEY (created_by) 
    REFERENCES public.user_profiles(id) 
    ON DELETE SET NULL
);

-- Add table comment
COMMENT ON TABLE public.documents IS 
'Metadata table tracking all uploaded files in Supabase Storage. Files are stored in the "submittal-files" bucket with organization-scoped paths.';

-- Add column comments
COMMENT ON COLUMN public.documents.id IS 'Unique document identifier, also used in storage path';
COMMENT ON COLUMN public.documents.organization_id IS 'Organization that owns this document - enforces multi-tenant isolation';
COMMENT ON COLUMN public.documents.project_id IS 'Optional: project this document belongs to';
COMMENT ON COLUMN public.documents.submittal_id IS 'Optional: submittal this document is attached to';
COMMENT ON COLUMN public.documents.bucket IS 'Supabase Storage bucket name (default: submittal-files)';
COMMENT ON COLUMN public.documents.path IS 'Full path within the bucket (e.g., org/{orgId}/submittal/{id}/{docId}/file.pdf)';
COMMENT ON COLUMN public.documents.original_filename IS 'Original filename as uploaded by user';
COMMENT ON COLUMN public.documents.mime_type IS 'File MIME type (e.g., application/pdf, application/vnd.openxmlformats-officedocument.wordprocessingml.document)';
COMMENT ON COLUMN public.documents.size_bytes IS 'File size in bytes';
COMMENT ON COLUMN public.documents.created_by IS 'User ID who uploaded the document';
COMMENT ON COLUMN public.documents.created_at IS 'Timestamp when document record was created';
COMMENT ON COLUMN public.documents.updated_at IS 'Timestamp when document record was last updated';

-- ============================================================================
-- STEP 2: Create indexes for performance
-- ============================================================================

-- Unique index on bucket + path (prevents duplicate storage paths)
CREATE UNIQUE INDEX idx_documents_bucket_path 
  ON public.documents(bucket, path);

-- Index for organization queries (most common)
CREATE INDEX idx_documents_organization_created 
  ON public.documents(organization_id, created_at DESC);

-- Index for submittal queries
CREATE INDEX idx_documents_submittal 
  ON public.documents(submittal_id) 
  WHERE submittal_id IS NOT NULL;

-- Index for project queries
CREATE INDEX idx_documents_project 
  ON public.documents(project_id) 
  WHERE project_id IS NOT NULL;

-- Index for created_by queries
CREATE INDEX idx_documents_created_by 
  ON public.documents(created_by);

-- ============================================================================
-- STEP 3: Enable Row Level Security
-- ============================================================================

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- STEP 4: Create RLS policies (organization-scoped)
-- ============================================================================

-- SELECT: Users can view documents in their organization
CREATE POLICY "documents_select_org_scoped"
  ON public.documents
  FOR SELECT
  USING (is_org_member(organization_id));

-- INSERT: Users can create documents in their organization
-- Also enforce that created_by matches the current user
CREATE POLICY "documents_insert_org_scoped"
  ON public.documents
  FOR INSERT
  WITH CHECK (
    is_org_member(organization_id) 
    AND created_by = auth.uid()
  );

-- UPDATE: Users can update documents in their organization
-- Prevent changing organization_id or created_by
CREATE POLICY "documents_update_org_scoped"
  ON public.documents
  FOR UPDATE
  USING (is_org_member(organization_id))
  WITH CHECK (
    is_org_member(organization_id)
    AND organization_id = (SELECT organization_id FROM public.documents WHERE id = documents.id)
    AND created_by = (SELECT created_by FROM public.documents WHERE id = documents.id)
  );

-- DELETE: Users can delete documents in their organization
CREATE POLICY "documents_delete_org_scoped"
  ON public.documents
  FOR DELETE
  USING (is_org_member(organization_id));

-- ============================================================================
-- STEP 5: Create trigger for updated_at timestamp
-- ============================================================================

-- Create function to update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_documents_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- Create trigger
CREATE TRIGGER trigger_update_documents_updated_at
  BEFORE UPDATE ON public.documents
  FOR EACH ROW
  EXECUTE FUNCTION public.update_documents_updated_at();

-- ============================================================================
-- VERIFICATION QUERIES
-- ============================================================================

-- Verify table structure:
-- SELECT column_name, data_type, is_nullable, column_default 
-- FROM information_schema.columns 
-- WHERE table_schema = 'public' AND table_name = 'documents'
-- ORDER BY ordinal_position;

-- Verify indexes:
-- SELECT indexname, indexdef 
-- FROM pg_indexes 
-- WHERE schemaname = 'public' AND tablename = 'documents';

-- Verify RLS is enabled:
-- SELECT tablename, rowsecurity FROM pg_tables 
-- WHERE schemaname = 'public' AND tablename = 'documents';

-- Verify policies:
-- SELECT policyname, cmd, roles, qual, with_check 
-- FROM pg_policies 
-- WHERE schemaname = 'public' AND tablename = 'documents';

-- ============================================================================
-- MIGRATION COMPLETE
-- ============================================================================

-- Summary:
-- ✓ Created documents table with organization_id, optional project_id/submittal_id
-- ✓ Added storage metadata columns (bucket, path, filename, mime_type, size)
-- ✓ Added audit columns (created_by, created_at, updated_at)
-- ✓ Created 5 indexes for query performance
-- ✓ Enabled RLS with organization-scoped policies
-- ✓ Created 4 policies (SELECT/INSERT/UPDATE/DELETE) using is_org_member()
-- ✓ Added trigger to auto-update updated_at timestamp
--
-- Next steps:
-- 1. Create Supabase Storage bucket "submittal-files" (private)
-- 2. Create Storage policies to match table RLS
-- 3. Implement server actions for document operations
