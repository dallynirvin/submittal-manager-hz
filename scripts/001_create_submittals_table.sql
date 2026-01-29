-- Create submittals table
create table if not exists public.submittals (
  id uuid primary key default gen_random_uuid(),
  due_date date not null,
  title text not null,
  project text not null,
  project_id uuid, -- Added project_id for foreign key relationship
  status text not null check (status in ('Unplanned', 'Planned', 'Active', 'Waiting', 'Pending', 'Approved', 'Rejected', 'Overdue')), -- Added 'Planned' to status check
  lead_time integer not null,
  anchor_date date not null,
  created_at timestamp with time zone default now()
);

-- Create projects table
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null, -- Removed unique constraint to allow duplicate project names
  total integer not null default 0,
  overdue integer not null default 0,
  status text not null check (status in ('Active', 'On Hold', 'Completed')),
  created_at timestamp with time zone default now()
);

-- Add foreign key constraint
alter table public.submittals
drop constraint if exists fk_submittals_project;

alter table public.submittals
add constraint fk_submittals_project
foreign key (project_id) references public.projects(id) on delete cascade;

-- Enable RLS
alter table public.submittals enable row level security;
alter table public.projects enable row level security;

-- Drop existing policies if they exist before creating new ones
drop policy if exists "Allow public to view all submittals" on public.submittals;
drop policy if exists "Allow public to view all projects" on public.projects;

-- Create policies for public read access (adjust based on your needs)
-- For now, allowing anyone to read all submittals and projects
create policy "Allow public to view all submittals"
  on public.submittals for select
  using (true);

create policy "Allow public to view all projects"
  on public.projects for select
  using (true);

-- If you want to add auth later, you can add insert/update/delete policies
-- that check auth.uid()
