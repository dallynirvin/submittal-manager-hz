-- Remove unique constraint from project name to allow multiple projects with the same name
-- Different organizations can have projects with the same name
-- Or the same organization might reuse project names over time

-- Drop the unique constraint on the name column
ALTER TABLE public.projects 
DROP CONSTRAINT IF EXISTS projects_name_key;

-- Verify the constraint was removed
SELECT conname, contype 
FROM pg_constraint 
WHERE conrelid = 'public.projects'::regclass 
AND conname = 'projects_name_key';
