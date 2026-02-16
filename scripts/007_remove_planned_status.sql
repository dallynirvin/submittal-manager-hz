-- Remove 'Planned' status from submittals

-- Update any submittals with 'Planned' status to 'Active' instead of 'Upcoming'
UPDATE submittals
SET status = 'Active'
WHERE status = 'Planned';

-- Update the check constraint to remove both 'Planned' and 'Upcoming'
ALTER TABLE submittals
DROP CONSTRAINT IF EXISTS submittals_status_check;

ALTER TABLE submittals
ADD CONSTRAINT submittals_status_check
CHECK (status IN ('Unplanned', 'Active', 'Waiting', 'Pending', 'Approved', 'Rejected'));
