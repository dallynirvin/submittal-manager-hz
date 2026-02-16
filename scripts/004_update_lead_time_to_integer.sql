-- Update lead_time column to be an integer instead of text
-- First, extract the number from existing string values and convert to integer
alter table public.submittals 
  alter column lead_time type integer 
  using cast(regexp_replace(lead_time, '[^0-9]', '', 'g') as integer);
