-- Add 'Overdue' status to the submittals table check constraint

-- Drop the existing constraint
ALTER TABLE public.submittals DROP CONSTRAINT IF EXISTS submittals_status_check;

-- Add the new constraint with 'Overdue' included
ALTER TABLE public.submittals ADD CONSTRAINT submittals_status_check 
  CHECK (status IN ('Unplanned', 'Active', 'Waiting', 'Pending', 'Approved', 'Rejected', 'Overdue'));
