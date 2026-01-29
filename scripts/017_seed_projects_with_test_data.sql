-- Seed realistic test data for projects table
-- This script fills in all the new extended fields with realistic construction/submittal management data

-- Get a sample organization ID (we'll use the first one)
-- Get a sample user ID (we'll use the first user created)

-- Update all existing projects with comprehensive test data
UPDATE public.projects
SET
  -- Project timeline (realistic construction project dates)
  start_date = CURRENT_DATE - INTERVAL '90 days',
  end_date = CURRENT_DATE + INTERVAL '120 days',
  
  -- Client information
  client_name = CASE id
    WHEN (SELECT id FROM projects LIMIT 1 OFFSET 0) THEN 'Johnson Construction LLC'
    WHEN (SELECT id FROM projects LIMIT 1 OFFSET 1) THEN 'BuildRight Contractors'
    WHEN (SELECT id FROM projects LIMIT 1 OFFSET 2) THEN 'Premier Development Corp'
    ELSE 'General Contractor Inc'
  END,
  
  client_reference = CASE id
    WHEN (SELECT id FROM projects LIMIT 1 OFFSET 0) THEN 'JC-2025-001'
    WHEN (SELECT id FROM projects LIMIT 1 OFFSET 1) THEN 'BR-2024-847'
    WHEN (SELECT id FROM projects LIMIT 1 OFFSET 2) THEN 'PDC-25-100'
    ELSE 'GC-' || SUBSTRING(id::text, 1, 8)
  END,
  
  -- Project location
  location = CASE id
    WHEN (SELECT id FROM projects LIMIT 1 OFFSET 0) THEN '123 Main Street, Downtown District, New York, NY 10001'
    WHEN (SELECT id FROM projects LIMIT 1 OFFSET 1) THEN '456 Commerce Avenue, Business Park, Los Angeles, CA 90001'
    WHEN (SELECT id FROM projects LIMIT 1 OFFSET 2) THEN '789 Development Way, Tech Corridor, Austin, TX 78701'
    ELSE '999 Project Road, Urban Area, Chicago, IL 60601'
  END,
  
  -- Timezone (IANA format)
  timezone = CASE id
    WHEN (SELECT id FROM projects LIMIT 1 OFFSET 0) THEN 'America/New_York'
    WHEN (SELECT id FROM projects LIMIT 1 OFFSET 1) THEN 'America/Los_Angeles'
    WHEN (SELECT id FROM projects LIMIT 1 OFFSET 2) THEN 'America/Chicago'
    ELSE 'America/Denver'
  END,
  
  -- Storage folder references (example paths)
  storage_folder_id = 'folder_' || SUBSTRING(id::text, 1, 8),
  storage_folder_path = '/projects/' || name || '/submittals',
  
  -- Default submittal lead time (in days) - reasonable for construction submittals
  default_submittal_lead_time_days = CASE id
    WHEN (SELECT id FROM projects LIMIT 1 OFFSET 0) THEN 14
    WHEN (SELECT id FROM projects LIMIT 1 OFFSET 1) THEN 10
    WHEN (SELECT id FROM projects LIMIT 1 OFFSET 2) THEN 21
    ELSE 7
  END;

-- Verify the update
SELECT 
  name, 
  client_name, 
  client_reference,
  location,
  start_date,
  end_date,
  timezone,
  default_submittal_lead_time_days
FROM public.projects
LIMIT 10;
