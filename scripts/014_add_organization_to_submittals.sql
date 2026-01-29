-- Add organization_id directly to submittals for better filtering and security
-- First, add the column
ALTER TABLE public.submittals
ADD COLUMN IF NOT EXISTS organization_id uuid;

-- Then add the foreign key constraint
ALTER TABLE public.submittals
ADD CONSTRAINT fk_submittals_organization 
FOREIGN KEY (organization_id) 
REFERENCES public.organizations(id) 
ON DELETE CASCADE;

-- Create index for faster organization-based queries
CREATE INDEX IF NOT EXISTS idx_submittals_organization_id ON public.submittals(organization_id);

-- Update existing submittals to inherit organization_id from their projects
UPDATE public.submittals s
SET organization_id = p.organization_id
FROM public.projects p
WHERE s.project_id = p.id
AND s.organization_id IS NULL;

-- Update RLS policies to filter by organization
DROP POLICY IF EXISTS "Allow public to view all submittals" ON public.submittals;
DROP POLICY IF EXISTS "Allow public to insert submittals" ON public.submittals;
DROP POLICY IF EXISTS "Allow public to update submittals" ON public.submittals;
DROP POLICY IF EXISTS "Allow public to delete submittals" ON public.submittals;
DROP POLICY IF EXISTS "Allow users to view organization submittals" ON public.submittals;
DROP POLICY IF EXISTS "Allow users to insert organization submittals" ON public.submittals;
DROP POLICY IF EXISTS "Allow users to update organization submittals" ON public.submittals;
DROP POLICY IF EXISTS "Allow users to delete organization submittals" ON public.submittals;

-- Create organization-scoped policies using correct column reference (id, not user_id)
CREATE POLICY "Allow users to view organization submittals"
  ON public.submittals FOR SELECT
  USING (
    organization_id IN (
      SELECT organization_id FROM public.user_profiles WHERE id = auth.uid()
    )
  );

CREATE POLICY "Allow users to insert organization submittals"
  ON public.submittals FOR INSERT
  WITH CHECK (
    organization_id IN (
      SELECT organization_id FROM public.user_profiles WHERE id = auth.uid()
    )
  );

CREATE POLICY "Allow users to update organization submittals"
  ON public.submittals FOR UPDATE
  USING (
    organization_id IN (
      SELECT organization_id FROM public.user_profiles WHERE id = auth.uid()
    )
  );

CREATE POLICY "Allow users to delete organization submittals"
  ON public.submittals FOR DELETE
  USING (
    organization_id IN (
      SELECT organization_id FROM public.user_profiles WHERE id = auth.uid()
    )
  );

-- Update projects RLS policies to be organization-scoped as well
DROP POLICY IF EXISTS "Allow public to view all projects" ON public.projects;
DROP POLICY IF EXISTS "Allow public to insert projects" ON public.projects;
DROP POLICY IF EXISTS "Allow public to update projects" ON public.projects;
DROP POLICY IF EXISTS "Allow public to delete projects" ON public.projects;
DROP POLICY IF EXISTS "Allow users to view organization projects" ON public.projects;
DROP POLICY IF EXISTS "Allow users to insert organization projects" ON public.projects;
DROP POLICY IF EXISTS "Allow users to update organization projects" ON public.projects;
DROP POLICY IF EXISTS "Allow users to delete organization projects" ON public.projects;

-- Create organization-scoped policies for projects using correct column reference
CREATE POLICY "Allow users to view organization projects"
  ON public.projects FOR SELECT
  USING (
    organization_id IN (
      SELECT organization_id FROM public.user_profiles WHERE id = auth.uid()
    )
  );

CREATE POLICY "Allow users to insert organization projects"
  ON public.projects FOR INSERT
  WITH CHECK (
    organization_id IN (
      SELECT organization_id FROM public.user_profiles WHERE id = auth.uid()
    )
  );

CREATE POLICY "Allow users to update organization projects"
  ON public.projects FOR UPDATE
  USING (
    organization_id IN (
      SELECT organization_id FROM public.user_profiles WHERE id = auth.uid()
    )
  );

CREATE POLICY "Allow users to delete organization projects"
  ON public.projects FOR DELETE
  USING (
    organization_id IN (
      SELECT organization_id FROM public.user_profiles WHERE id = auth.uid()
    )
  );
