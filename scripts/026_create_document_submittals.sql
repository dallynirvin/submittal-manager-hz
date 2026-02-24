-- Migration 026: Create document_submittals join table
--
-- OBJECTIVE:
-- Move document ownership to the project level.
-- A document may be linked to many submittals via this join table.
-- Uploading from the submittal dialog creates both a documents row (project-owned)
-- and a document_submittals link row.
--
-- CHANGES:
-- 1. Create document_submittals join table with unique constraint + cascading deletes
-- 2. Enable RLS consistent with the existing org-scoped pattern (is_org_member via documents join)

-- ============================================================================
-- STEP 1: Create join table
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.document_submittals (
  document_id  uuid NOT NULL REFERENCES public.documents(id)  ON DELETE CASCADE,
  submittal_id uuid NOT NULL REFERENCES public.submittals(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid NULL REFERENCES public.user_profiles(id) ON DELETE SET NULL,

  CONSTRAINT document_submittals_pkey PRIMARY KEY (document_id, submittal_id)
);

-- Unique constraint is already satisfied by the composite PK above, but add an
-- explicit named unique constraint so conflict errors are predictable.
-- (ON CONFLICT ON CONSTRAINT document_submittals_unique or code 23505)
ALTER TABLE public.document_submittals
  ADD CONSTRAINT document_submittals_unique UNIQUE (document_id, submittal_id);

COMMENT ON TABLE public.document_submittals IS
'Join table linking project-owned documents to submittals. A document may appear in many submittals.';

-- ============================================================================
-- STEP 2: Indexes
-- ============================================================================

-- Lookup by submittal (most common: list docs for a submittal)
CREATE INDEX IF NOT EXISTS idx_doc_submittals_submittal
  ON public.document_submittals(submittal_id);

-- Lookup by document (cascade checks)
CREATE INDEX IF NOT EXISTS idx_doc_submittals_document
  ON public.document_submittals(document_id);

-- ============================================================================
-- STEP 3: Enable RLS
-- ============================================================================

ALTER TABLE public.document_submittals ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- STEP 4: RLS policies
--
-- Org membership is checked by joining to the parent documents table, which
-- already carries organization_id and is protected by is_org_member().
-- This avoids duplicating org_id on the join table.
-- ============================================================================

-- SELECT: user can read links whose document belongs to their org
CREATE POLICY "doc_submittals_select_org_scoped"
  ON public.document_submittals
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.id = document_id
        AND is_org_member(d.organization_id)
    )
  );

-- INSERT: user can create links for documents in their org
CREATE POLICY "doc_submittals_insert_org_scoped"
  ON public.document_submittals
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.id = document_id
        AND is_org_member(d.organization_id)
    )
  );

-- DELETE: user can remove links for documents in their org
CREATE POLICY "doc_submittals_delete_org_scoped"
  ON public.document_submittals
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.id = document_id
        AND is_org_member(d.organization_id)
    )
  );

-- ============================================================================
-- MIGRATION COMPLETE
-- ============================================================================
-- Summary:
-- + document_submittals (document_id PK+FK, submittal_id PK+FK, created_at, created_by)
-- + UNIQUE constraint on (document_id, submittal_id) — idempotent inserts use ON CONFLICT DO NOTHING
-- + ON DELETE CASCADE on both FKs
-- + RLS enabled: SELECT / INSERT / DELETE via is_org_member on parent documents row
