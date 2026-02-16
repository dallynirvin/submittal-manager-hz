-- Drop existing policies if they exist
drop policy if exists "Allow public to insert submittals" on public.submittals;
drop policy if exists "Allow public to update submittals" on public.submittals;
drop policy if exists "Allow public to delete submittals" on public.submittals;
drop policy if exists "Allow public to insert projects" on public.projects;
drop policy if exists "Allow public to update projects" on public.projects;
drop policy if exists "Allow public to delete projects" on public.projects;

-- Create policies for submittals table
-- Allow anyone to insert submittals
create policy "Allow public to insert submittals"
  on public.submittals for insert
  with check (true);

-- Allow anyone to update submittals
create policy "Allow public to update submittals"
  on public.submittals for update
  using (true);

-- Allow anyone to delete submittals
create policy "Allow public to delete submittals"
  on public.submittals for delete
  using (true);

-- Create policies for projects table
-- Allow anyone to insert projects
create policy "Allow public to insert projects"
  on public.projects for insert
  with check (true);

-- Allow anyone to update projects
create policy "Allow public to update projects"
  on public.projects for update
  using (true);

-- Allow anyone to delete projects
create policy "Allow public to delete projects"
  on public.projects for delete
  using (true);
