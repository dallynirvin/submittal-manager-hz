-- Create organizations table
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null, -- Removed unique constraint from name to allow duplicate organization names
  created_at timestamp with time zone default now()
);

-- Create user_profiles table to link users to organizations
create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text,
  created_at timestamp with time zone default now()
);

-- Add organization_id to projects table
alter table public.projects
add column if not exists organization_id uuid references public.organizations(id) on delete cascade;

-- Enable RLS on new tables
alter table public.organizations enable row level security;
alter table public.user_profiles enable row level security;

-- Drop existing policies if they exist
drop policy if exists "Allow public to view organizations" on public.organizations;
drop policy if exists "Allow public to insert organizations" on public.organizations;
drop policy if exists "Allow public to update organizations" on public.organizations;
drop policy if exists "Allow public to delete organizations" on public.organizations;

drop policy if exists "Users can view their own profile" on public.user_profiles;
drop policy if exists "Users can insert their own profile" on public.user_profiles;
drop policy if exists "Users can update their own profile" on public.user_profiles;

-- Create RLS policies for organizations
create policy "Allow public to view organizations"
  on public.organizations for select
  using (true);

create policy "Allow public to insert organizations"
  on public.organizations for insert
  with check (true);

create policy "Allow public to update organizations"
  on public.organizations for update
  using (true);

create policy "Allow public to delete organizations"
  on public.organizations for delete
  using (true);

-- Create RLS policies for user_profiles
create policy "Users can view their own profile"
  on public.user_profiles for select
  using (auth.uid() = id);

create policy "Users can insert their own profile"
  on public.user_profiles for insert
  with check (auth.uid() = id);

create policy "Users can update their own profile"
  on public.user_profiles for update
  using (auth.uid() = id);

-- Create some default organizations for testing
insert into public.organizations (name) values
  ('Acme Construction'),
  ('BuildRight Inc'),
  ('Summit Builders');
