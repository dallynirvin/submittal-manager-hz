-- Get the first organization ID to assign to existing projects
do $$
declare
  default_org_id uuid;
begin
  -- Get the first organization (or create a default one)
  select id into default_org_id from public.organizations limit 1;
  
  if default_org_id is null then
    insert into public.organizations (name) values ('Default Organization')
    returning id into default_org_id;
  end if;
  
  -- Update all existing projects to have this organization
  update public.projects
  set organization_id = default_org_id
  where organization_id is null;
  
  -- Make organization_id required after updating existing data
  alter table public.projects
  alter column organization_id set not null;
end $$;
