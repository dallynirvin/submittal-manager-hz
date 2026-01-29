-- Remove default_submittal_lead_time_days column from projects table
-- This field is being removed as it's no longer needed in the application

-- First, drop the check constraint if it exists
ALTER TABLE projects 
DROP CONSTRAINT IF EXISTS projects_default_submittal_lead_time_days_check;

-- Then drop the column
ALTER TABLE projects 
DROP COLUMN IF EXISTS default_submittal_lead_time_days;

-- Verify the column has been removed
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_schema = 'public' 
  AND table_name = 'projects'
ORDER BY ordinal_position;
