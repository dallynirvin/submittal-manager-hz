-- Remove 'Upcoming' status from submittals table
-- Update any submittals with 'Upcoming' status to 'Active'
UPDATE public.submittals
SET status = 'Active'
WHERE status = 'Upcoming';

-- Remove the upcoming column from projects table
ALTER TABLE public.projects
DROP COLUMN IF EXISTS upcoming;

-- Update the status check constraint to remove 'Upcoming'
ALTER TABLE public.submittals
DROP CONSTRAINT IF EXISTS submittals_status_check;

ALTER TABLE public.submittals
ADD CONSTRAINT submittals_status_check
CHECK (status IN ('Unplanned', 'Active', 'Waiting', 'Pending', 'Approved', 'Rejected'));
