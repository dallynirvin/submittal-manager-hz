-- Rename start_date to anchor_date and remove description and notes columns
ALTER TABLE public.submittals 
  RENAME COLUMN start_date TO anchor_date;

ALTER TABLE public.submittals 
  DROP COLUMN IF EXISTS description,
  DROP COLUMN IF EXISTS notes;
