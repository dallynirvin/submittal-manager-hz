-- Remove unique constraint from organization name
-- Multiple organizations can have the same name

alter table public.organizations
drop constraint if exists organizations_name_key;

-- Update the insert statement to not use "on conflict" since there's no unique constraint
-- This is just for documentation purposes
