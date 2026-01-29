-- Add 'Planned' status and create foreign key relationship between submittals and projects

-- Step 1: Add project_id column to submittals table
ALTER TABLE public.submittals 
ADD COLUMN IF NOT EXISTS project_id uuid;

-- Step 2: Update existing submittals to link to projects by name
UPDATE public.submittals s
SET project_id = p.id
FROM public.projects p
WHERE s.project = p.name;

-- Step 3: Add foreign key constraint
ALTER TABLE public.submittals
ADD CONSTRAINT fk_submittals_project
FOREIGN KEY (project_id) 
REFERENCES public.projects(id)
ON DELETE CASCADE;

-- Step 4: Update status check constraint to include 'Planned'
ALTER TABLE public.submittals 
DROP CONSTRAINT IF EXISTS submittals_status_check;

ALTER TABLE public.submittals
ADD CONSTRAINT submittals_status_check 
CHECK (status IN ('Unplanned', 'Planned', 'Active', 'Waiting', 'Pending', 'Approved', 'Rejected', 'Overdue'));

-- Step 5: We'll keep the project text column for now for backward compatibility
-- But future inserts should use project_id
