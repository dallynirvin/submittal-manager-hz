-- Clean seed data for submittals and projects
-- All dates are set to realistic 2025 timeline

-- Clear existing test data first
DELETE FROM public.submittals;
DELETE FROM public.projects;

-- Get the default organization (assumes one exists from script 012)
DO $$
DECLARE
  default_org_id uuid;
BEGIN
  SELECT id INTO default_org_id FROM public.organizations LIMIT 1;
  
  -- Removed ON CONFLICT clause since projects table has no unique constraint on name
  -- Insert clean project data with organization_id
  INSERT INTO public.projects (name, total, overdue, status, organization_id) VALUES
    ('West Tower', 24, 2, 'Active', default_org_id),
    ('East Plaza', 18, 1, 'Active', default_org_id),
    ('North Campus', 15, 1, 'Active', default_org_id);

  -- Removed ON CONFLICT clause since submittals table has no unique constraints
  -- Insert clean submittal data with 2025 dates, project_id, and organization_id
  INSERT INTO public.submittals (due_date, title, project, status, lead_time, anchor_date, project_id, organization_id) VALUES
    ('2025-12-15', 'Structural Steel Beam Specs', 'West Tower', 'Active', 21, '2025-11-24', (SELECT id FROM public.projects WHERE name = 'West Tower'), default_org_id),
    ('2025-12-18', 'HVAC System Layout Plans', 'East Plaza', 'Active', 14, '2025-12-04', (SELECT id FROM public.projects WHERE name = 'East Plaza'), default_org_id),
    ('2025-12-10', 'Foundation Concrete Mix Design', 'West Tower', 'Approved', 28, '2025-11-12', (SELECT id FROM public.projects WHERE name = 'West Tower'), default_org_id),
    ('2025-12-20', 'Electrical Panel Schedule', 'North Campus', 'Planned', 10, '2025-12-10', (SELECT id FROM public.projects WHERE name = 'North Campus'), default_org_id),
    ('2025-12-08', 'Plumbing Fixture Cut Sheets', 'East Plaza', 'Rejected', 7, '2025-12-01', (SELECT id FROM public.projects WHERE name = 'East Plaza'), default_org_id),
    ('2025-12-22', 'Fire Alarm System Diagram', 'West Tower', 'Pending', 18, '2025-12-04', (SELECT id FROM public.projects WHERE name = 'West Tower'), default_org_id),
    ('2025-12-12', 'Window Installation Details', 'North Campus', 'Waiting', 12, '2025-11-30', (SELECT id FROM public.projects WHERE name = 'North Campus'), default_org_id),
    ('2025-12-25', 'Roofing Material Specifications', 'East Plaza', 'Unplanned', 30, '2025-11-25', (SELECT id FROM public.projects WHERE name = 'East Plaza'), default_org_id),
    ('2025-12-28', 'Interior Paint Schedule', 'West Tower', 'Planned', 15, '2025-12-13', (SELECT id FROM public.projects WHERE name = 'West Tower'), default_org_id),
    ('2025-11-28', 'Concrete Rebar Detailing', 'West Tower', 'Overdue', 14, '2025-11-14', (SELECT id FROM public.projects WHERE name = 'West Tower'), default_org_id),
    ('2025-12-01', 'Elevator Equipment Schedule', 'East Plaza', 'Overdue', 21, '2025-11-10', (SELECT id FROM public.projects WHERE name = 'East Plaza'), default_org_id),
    ('2025-12-05', 'Curtain Wall Shop Drawings', 'North Campus', 'Overdue', 30, '2025-11-05', (SELECT id FROM public.projects WHERE name = 'North Campus'), default_org_id),
    ('2025-11-25', 'Mechanical Duct Layout', 'West Tower', 'Overdue', 10, '2025-11-15', (SELECT id FROM public.projects WHERE name = 'West Tower'), default_org_id);
END $$;
