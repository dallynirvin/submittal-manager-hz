-- Migration 025: Enforce project_id NOT NULL constraint on submittals table
-- This ensures every submittal must be associated with a valid project

-- First, update any existing submittals that have NULL project_id
-- (This should not happen in production, but handles edge cases)
UPDATE submittals
SET project_id = (
  SELECT id FROM projects 
  WHERE projects.name = submittals.project 
  AND projects.organization_id = submittals.organization_id
  LIMIT 1
)
WHERE project_id IS NULL AND project IS NOT NULL;

-- Add NOT NULL constraint to project_id
ALTER TABLE submittals 
ALTER COLUMN project_id SET NOT NULL;

-- Add a check constraint to ensure project belongs to same organization
ALTER TABLE submittals
ADD CONSTRAINT submittals_project_org_match
CHECK (
  EXISTS (
    SELECT 1 FROM projects 
    WHERE projects.id = submittals.project_id 
    AND projects.organization_id = submittals.organization_id
  )
);

-- Add comment documenting the constraint
COMMENT ON COLUMN submittals.project_id IS 'Required foreign key to projects table. Every submittal must be associated with a project.';
