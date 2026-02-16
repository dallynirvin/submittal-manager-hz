-- Add extended fields to projects table for better project management

-- 1) start_date - Planned or actual project start date
ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS start_date DATE;

-- 2) end_date - Planned or actual project completion date
ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS end_date DATE;

-- 3) archived - Soft-delete flag to hide projects
ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT FALSE;

-- 4) storage_folder_id - Provider-specific ID for project folder
ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS storage_folder_id TEXT;

-- 5) storage_folder_path - Human-readable path for project folder
ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS storage_folder_path TEXT;

-- 6) client_name - Name of the client/owner/GC
ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS client_name TEXT;

-- 7) client_reference - External reference or contract number
ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS client_reference TEXT;

-- 8) location - Textual location of the project
ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS location TEXT;

-- 9) default_submittal_lead_time_days - Default lead time for submittals
ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS default_submittal_lead_time_days INTEGER;

-- 10) timezone - IANA time zone identifier
ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS timezone TEXT;

-- 11) created_by_user_id - User who created the project
ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS created_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

-- 12) updated_at - Timestamp of last update
ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Add CHECK constraints
-- Ensure end_date is not before start_date when both are set
ALTER TABLE public.projects
DROP CONSTRAINT IF EXISTS projects_dates_check;

ALTER TABLE public.projects
ADD CONSTRAINT projects_dates_check
CHECK (
  (start_date IS NULL OR end_date IS NULL) OR (start_date <= end_date)
);

-- Ensure default_submittal_lead_time_days is non-negative when set
ALTER TABLE public.projects
DROP CONSTRAINT IF EXISTS projects_lead_time_check;

ALTER TABLE public.projects
ADD CONSTRAINT projects_lead_time_check
CHECK (
  default_submittal_lead_time_days IS NULL OR default_submittal_lead_time_days >= 0
);

-- Create a trigger to automatically update updated_at on row changes
CREATE OR REPLACE FUNCTION update_projects_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS projects_updated_at_trigger ON public.projects;

CREATE TRIGGER projects_updated_at_trigger
BEFORE UPDATE ON public.projects
FOR EACH ROW
EXECUTE FUNCTION update_projects_updated_at();

-- Backfill updated_at for existing rows to match created_at
UPDATE public.projects
SET updated_at = COALESCE(created_at, NOW())
WHERE updated_at IS NULL OR updated_at < created_at;
