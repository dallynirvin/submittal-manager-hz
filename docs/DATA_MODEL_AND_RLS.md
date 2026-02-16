# Data Model & Row-Level Security

## Database Schema Overview

Submit Manager uses **Supabase PostgreSQL** with the following core tables:

```
auth.users (Supabase managed)
    ↓ (1:1)
user_profiles
    ↓ (N:1)
organizations
    ↓ (1:N)
projects
    ↓ (1:N)
submittals
```

## Tables & Relationships

### `auth.users` (Supabase Auth Schema)

**Managed by Supabase Auth**—not directly modified by application code.

**Key columns**:
- `id` (UUID, PK) - User identifier
- `email` (TEXT) - User's email address
- `encrypted_password` (TEXT) - Hashed password
- `email_confirmed_at` (TIMESTAMP) - Email verification timestamp
- `created_at` (TIMESTAMP)
- `last_sign_in_at` (TIMESTAMP)

**Relationship**: 1 user ↔ 1 user_profile (linked by `user_profiles.id = auth.users.id`)

**Access pattern**: Read-only via `supabase.auth.getUser()` in application code

---

### `user_profiles` (Public Schema)

**Purpose**: Extended user metadata and organization association

**Columns**:
- `id` (UUID, PK) - **Same as auth.users.id** (not auto-generated)
- `email` (TEXT, NOT NULL) - Duplicated from auth.users for convenience
- `organization_id` (UUID, FK → organizations.id) - Which organization this user belongs to
- `role` (TEXT) - User's role: "Admin", "Manager", "Member", "Viewer"
- `first_name` (TEXT)
- `last_name` (TEXT)
- `phone_number` (TEXT)
- `job_title` (TEXT)
- `department` (TEXT)
- `timezone` (TEXT) - e.g., "America/New_York", "Europe/London"
- `avatar_url` (TEXT) - Profile picture URL (currently unused)
- `created_at` (TIMESTAMP, default NOW())

**Relationships**:
- 1 user_profile ↔ 1 auth.users (via `id`)
- N user_profiles ↔ 1 organization (via `organization_id`)

**Key constraints**:
- `id` is PRIMARY KEY (manually set to match auth.users.id)
- `organization_id` is FOREIGN KEY to organizations(id)
- **⚠️ No UNIQUE constraint on id** - Could theoretically have duplicate profiles (application prevents this)

**Access pattern**:
```sql
-- Get current user's profile
SELECT * FROM user_profiles WHERE id = auth.uid()

-- Get all users in an organization
SELECT * FROM user_profiles WHERE organization_id = 'org-uuid'
```

**RLS Status**: **ENABLED**

---

### `organizations` (Public Schema)

**Purpose**: Top-level tenant for multi-tenancy

**Columns**:
- `id` (UUID, PK, default gen_random_uuid())
- `name` (TEXT, NOT NULL) - Organization display name
- `created_at` (TIMESTAMP, default NOW())

**Relationships**:
- 1 organization ↔ N user_profiles
- 1 organization ↔ N projects
- 1 organization ↔ N submittals

**Access pattern**:
```sql
-- Create organization during onboarding
INSERT INTO organizations (name) VALUES ('Acme Construction')
RETURNING id

-- Get organization details
SELECT * FROM organizations WHERE id = 'org-uuid'
```

**RLS Status**: **ENABLED**

**Current policies**:
- Public CRUD allowed (⚠️ overly permissive - any authenticated user can modify any org)

---

### `projects` (Public Schema)

**Purpose**: Construction projects/jobs that contain submittals

**Columns**:
- `id` (UUID, PK, default gen_random_uuid())
- `organization_id` (UUID, FK → organizations.id, NOT NULL)
- `created_by_user_id` (UUID, FK → user_profiles.id)
- `name` (TEXT, NOT NULL) - Project name/identifier
- `location` (TEXT) - Project site address
- `client_name` (TEXT)
- `client_reference` (TEXT) - Client's project code/number
- `start_date` (DATE)
- `end_date` (DATE)
- `timezone` (TEXT) - Project timezone (currently unused in calculations)
- `status` (TEXT) - Project status: "Active", "On Hold", "Completed", "Archived"
- `total` (INTEGER, default 0) - Total submittal count (denormalized, not always accurate)
- `overdue` (INTEGER, default 0) - Overdue submittal count (denormalized)
- `archived` (BOOLEAN, default false)
- `storage_folder_path` (TEXT) - Future: path for file storage
- `created_at` (TIMESTAMP, default NOW())

**Relationships**:
- N projects ↔ 1 organization (via `organization_id`)
- N projects ↔ 1 creator (via `created_by_user_id`)
- 1 project ↔ N submittals (via `submittals.project_id` AND `submittals.project` name)

**Key constraints**:
- `organization_id` is FOREIGN KEY to organizations(id)
- `created_by_user_id` is FOREIGN KEY to user_profiles(id)

**Access pattern**:
```sql
-- Get all projects for an organization
SELECT * FROM projects 
WHERE organization_id = 'org-uuid'
ORDER BY created_at DESC

-- Get single project
SELECT * FROM projects WHERE id = 'project-uuid'
```

**RLS Status**: **ENABLED**

**Current policies**:
- Users can SELECT/INSERT/UPDATE/DELETE projects where `organization_id` matches their org
- ⚠️ Also has a public SELECT policy (security risk - see below)

---

### `submittals` (Public Schema)

**Purpose**: Individual submittal items (deliverables with due dates)

**Columns**:
- `id` (UUID, PK, default gen_random_uuid())
- `organization_id` (UUID, FK → organizations.id, NOT NULL)
- `project` (TEXT) - **Project NAME** (legacy, string identifier)
- `project_id` (UUID, FK → projects.id, **NULLABLE**) - Proper foreign key (added later)
- `title` (TEXT, NOT NULL) - Submittal name/description
- `status` (TEXT, default 'Unplanned') - Lifecycle status:
  - "Unplanned", "Planned", "Active", "Waiting", "Pending", "Approved", "Rejected", "Overdue"
- `anchor_date` (DATE, NOT NULL) - Date when work must be complete
- `lead_time` (INTEGER, default 0) - Days before anchor_date to submit
- `due_date` (DATE) - **Stored but recalculated**: anchor_date - lead_time
- `created_at` (TIMESTAMP, default NOW())

**Relationships**:
- N submittals ↔ 1 organization (via `organization_id`)
- N submittals ↔ 1 project (via `project_id`, but also stores `project` name for legacy compatibility)

**Key constraints**:
- `organization_id` is FOREIGN KEY to organizations(id)
- `project_id` is FOREIGN KEY to projects(id) **BUT NULLABLE**
- `anchor_date` is NOT NULL

**Access pattern**:
```sql
-- Get all submittals for an organization
SELECT * FROM submittals 
WHERE organization_id = 'org-uuid'
ORDER BY due_date ASC

-- Get submittals for a specific project
SELECT * FROM submittals 
WHERE project_id = 'project-uuid'
OR project = 'project-name'  -- Fallback for legacy data
ORDER BY due_date ASC

-- Create submittal
INSERT INTO submittals (
  organization_id, 
  project, 
  project_id,
  title, 
  anchor_date, 
  lead_time, 
  due_date
) VALUES (
  'org-uuid',
  'Project Alpha',
  'project-uuid',
  'Steel Beam Submittal',
  '2026-06-01',
  14,
  '2026-05-18'  -- Calculated: 2026-06-01 minus 14 days
)
```

**RLS Status**: **ENABLED**

**Current policies**:
- Users can SELECT/INSERT/UPDATE/DELETE submittals where `organization_id` matches their org
- ⚠️ Also has a public SELECT policy (security risk - see below)

---

## Row-Level Security (RLS) Analysis

### Policy Status Summary

| Table | RLS Enabled? | Org-Scoped Policies? | Security Status |
|-------|--------------|----------------------|-----------------|
| `auth.users` | ✅ (Supabase managed) | N/A | ✅ Secure |
| `user_profiles` | ✅ | ✅ Users can only see their own profile | ✅ Secure |
| `organizations` | ✅ | ❌ Public CRUD allowed | ⚠️ Too permissive |
| `projects` | ✅ | ⚠️ Has org-scoped policies BUT also public SELECT | ⚠️ Leaks data |
| `submittals` | ✅ | ⚠️ Has org-scoped policies BUT also public SELECT | ⚠️ Leaks data |

### Detailed Policy Review

#### `user_profiles` Policies ✅

**SELECT Policy: "Users can view their own profile"**
```sql
USING (id = auth.uid())
```
✅ **Secure**: Users can only see their own row

**INSERT Policy: "Users can insert their own profile"**
```sql
WITH CHECK (id = auth.uid())
```
✅ **Secure**: Users can only create a profile for themselves

**UPDATE Policy: "Users can update their own profile"**
```sql
USING (id = auth.uid())
WITH CHECK (id = auth.uid())
```
✅ **Secure**: Users can only modify their own profile

**Gap**: No policy to allow org admins to view all user_profiles in their organization. Currently, Team Members component queries `user_profiles` without additional filtering, which may fail due to RLS.

#### `organizations` Policies ⚠️

**Current policies**: Allow public CRUD (INSERT, SELECT, UPDATE, DELETE for any authenticated user)

**Risk**: 
- Any user can read any organization's name and ID
- Any user can modify or delete any organization
- No tenant isolation at the database level

**Recommended fix**: Replace with org-scoped policies:
```sql
-- Only allow viewing orgs the user belongs to
CREATE POLICY "Users can view their organization" ON organizations
FOR SELECT USING (
  id IN (
    SELECT organization_id FROM user_profiles WHERE id = auth.uid()
  )
);

-- Only admins can update organization details
CREATE POLICY "Admins can update org" ON organizations
FOR UPDATE USING (
  id IN (
    SELECT organization_id FROM user_profiles 
    WHERE id = auth.uid() AND role = 'Admin'
  )
);
```

#### `projects` Policies ⚠️

**Org-scoped policies** (correct but overridden by public policy):
- SELECT: `organization_id IN (SELECT organization_id FROM user_profiles WHERE id = auth.uid())`
- INSERT/UPDATE/DELETE: Same pattern

**Problem: Public SELECT policy**
```sql
-- This policy exists and overrides the org-scoped one
POLICY "Allow public to view all" ON projects
FOR SELECT USING (true)
```

**Risk**: Any authenticated user can query ALL projects across ALL organizations by simply not including the `organization_id` filter in their query.

**Current mitigation**: Application code always includes `.eq("organization_id", orgId)` in queries

**Proper fix**: **Delete the public SELECT policy**. The org-scoped policy is sufficient.

#### `submittals` Policies ⚠️

**Org-scoped policies** (correct but overridden by public policy):
- SELECT: `organization_id IN (SELECT organization_id FROM user_profiles WHERE id = auth.uid())`
- INSERT/UPDATE/DELETE: Same pattern

**Problem: Public SELECT policy**
```sql
POLICY "Allow public to view all" ON submittals
FOR SELECT USING (true)
```

**Risk**: Same as projects—any authenticated user can read all submittals.

**Current mitigation**: Application code always filters by `organization_id`

**Proper fix**: **Delete the public SELECT policy**.

---

## Data Integrity Issues

### Issue 1: Dual Project Identifiers

**Problem**: Submittals have both `project` (TEXT name) and `project_id` (UUID foreign key)

**Why**: 
- Originally, submittals only had `project` (name string)
- Later added `project_id` as proper foreign key
- Existing submittals have `project_id = NULL`

**Current state**:
- New submittals populate both fields
- Old submittals only have `project` field
- Filtering logic checks both: `item.project === projectName || item.project_id === projectId`

**Risk**:
- If project name changes, old submittals with only `project` name won't match
- Database integrity is weak—no foreign key enforcement on legacy data

**Solution**:
1. Backfill `project_id` for all submittals by joining on `project` name
2. Make `project_id` NOT NULL
3. Remove `project` column (or keep as denormalized cache for display)

### Issue 2: Denormalized Counts on Projects

**Problem**: `projects.total` and `projects.overdue` columns are manually updated counters

**Risk**:
- Counters can drift out of sync with actual submittal counts
- No database triggers to keep them updated
- Application code doesn't always update them

**Current state**:
- Projects page calculates stats on the fly from projects table (not submittals)
- Dashboard ignores these fields and queries submittals directly

**Solution**:
- Either: Remove these columns and always calculate on-demand
- Or: Add database triggers to maintain counts automatically

### Issue 3: `due_date` Stored But Always Recalculated

**Problem**: Submittals table has `due_date` column, but UI always calculates `anchor_date - lead_time`

**Risk**:
- Database column can become stale if anchor_date or lead_time changes
- No single source of truth

**Current state**:
- SubmittalDialog sets `due_date` on INSERT/UPDATE
- All rendering code calls `calculateDueDate()` instead of using stored value

**Solution**:
- Either: Remove `due_date` column and only calculate in application
- Or: Use database-generated column `due_date DATE GENERATED ALWAYS AS (anchor_date - lead_time * INTERVAL '1 day') STORED`

---

## Query Performance Considerations

### Indexes Needed

**Current indexes** (assumed based on Supabase defaults):
- Primary keys: All `id` columns
- Foreign keys: Possibly auto-indexed by Supabase

**Recommended additional indexes**:
```sql
-- Org-scoped queries are frequent
CREATE INDEX idx_projects_org_id ON projects(organization_id);
CREATE INDEX idx_submittals_org_id ON submittals(organization_id);
CREATE INDEX idx_user_profiles_org_id ON user_profiles(organization_id);

-- Submittal queries often filter by project
CREATE INDEX idx_submittals_project_id ON submittals(project_id);

-- Dashboard sorts by due_date
CREATE INDEX idx_submittals_due_date ON submittals(due_date);

-- Filtering by status is common
CREATE INDEX idx_submittals_status ON submittals(status);

-- Composite index for common query pattern
CREATE INDEX idx_submittals_org_project ON submittals(organization_id, project_id);
```

### Query Patterns to Watch

**Large org queries**:
- Dashboard loads ALL submittals for organization at once
- For orgs with 1000+ submittals, this could be slow
- Consider pagination or lazy loading if performance degrades

**Repeated org_id lookups**:
- Every component queries `user_profiles` to get `organization_id`
- Should cache this in React Context or SWR

---

## Future Schema Considerations

### Potential Additions

1. **Submittal comments/history**
   - `submittal_comments` table with `submittal_id` foreign key
   - Track discussion threads on each submittal

2. **File attachments**
   - `submittal_files` table linking to Supabase Storage
   - Or: JSON array in submittals table with file metadata

3. **Audit logs**
   - `audit_logs` table tracking all changes to projects/submittals
   - Include: user_id, action, table_name, row_id, old_values, new_values, timestamp

4. **Invitations**
   - `pending_invitations` table for email-based team invites
   - Status: pending, accepted, expired

5. **Notifications**
   - `notifications` table for in-app notifications
   - Link to user_profiles, track read/unread state

### Potential Removals

1. **projects.total, projects.overdue** - Calculated fields, hard to maintain
2. **submittals.project** (name) - Redundant with project_id foreign key
3. **submittals.due_date** - Should be generated column or removed entirely
