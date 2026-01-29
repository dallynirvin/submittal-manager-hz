# RLS Security Migration - Script 021

## Executive Summary

This migration fixes critical security vulnerabilities in the Submit Manager database by removing permissive "public" Row Level Security (RLS) policies and replacing them with strict organization-scoped access controls.

**Before this migration**: Any authenticated user could read ALL projects and submittals across ALL organizations.

**After this migration**: Users can ONLY access data belonging to their organization.

---

## Problem Analysis

### Vulnerabilities Found

Through database schema inspection, the following security issues were identified:

#### 1. **Projects Table** - Permissive SELECT Policy
- **Policy Name**: "Allow public to view all projects"
- **Risk**: Any authenticated user could query and view all projects across all organizations
- **Created In**: `scripts/001_create_submittals_table.sql` (line 46)
- **Still Active**: YES (never properly removed despite script 014 creating org-scoped policies)

#### 2. **Submittals Table** - Permissive SELECT Policy
- **Policy Name**: "Allow public to view all submittals"
- **Risk**: Any authenticated user could query and view all submittals across all organizations
- **Created In**: `scripts/001_create_submittals_table.sql` (line 42)
- **Still Active**: YES (never properly removed despite script 014 creating org-scoped policies)

#### 3. **Organizations Table** - Fully Public CRUD
- **Policies**: "Allow public to view/insert/update/delete organizations"
- **Risk**: Any authenticated user could view all organizations, potentially modify or delete them
- **Created In**: `scripts/012_create_organizations_table.sql`
- **Still Active**: YES

#### 4. **Policy Duplication Issue**
Script 014 (`add_organization_to_submittals.sql`) attempted to add organization-scoped policies but:
- Did NOT properly drop the old permissive policies from script 001
- Created duplicate policies that coexisted
- The permissive policies took precedence, allowing unrestricted access

---

## Solution Implemented

### File Created
- **Path**: `scripts/021_tighten_rls_security.sql`
- **Lines**: 216 lines of SQL with comprehensive comments

### Changes Made

#### 1. Helper Function (Lines 18-36)
Created `is_org_member(p_org_id uuid)` function:
- Returns `true` if `auth.uid()` belongs to the specified organization
- Used consistently across all RLS policies
- `SECURITY INVOKER` mode (uses caller's permissions)
- Stable function (can be cached for performance)

**Logic**:
```sql
SELECT EXISTS (
  SELECT 1
  FROM public.user_profiles
  WHERE id = auth.uid()
    AND organization_id = p_org_id
);
```

#### 2. Removed 20 Policies (Lines 38-67)

**Projects** - Removed 8 policies:
- ❌ "Allow public to view all projects" (SELECT)
- ❌ "Allow public to insert projects" (INSERT)
- ❌ "Allow public to update projects" (UPDATE)
- ❌ "Allow public to delete projects" (DELETE)
- ❌ "Allow users to view organization projects" (duplicate SELECT)
- ❌ "Allow users to insert organization projects" (duplicate INSERT)
- ❌ "Allow users to update organization projects" (duplicate UPDATE)
- ❌ "Allow users to delete organization projects" (duplicate DELETE)

**Submittals** - Removed 8 policies:
- ❌ "Allow public to view all submittals" (SELECT)
- ❌ "Allow public to insert submittals" (INSERT)
- ❌ "Allow public to update submittals" (UPDATE)
- ❌ "Allow public to delete submittals" (DELETE)
- ❌ "Allow users to view organization submittals" (duplicate SELECT)
- ❌ "Allow users to insert organization submittals" (duplicate INSERT)
- ❌ "Allow users to update organization submittals" (duplicate UPDATE)
- ❌ "Allow users to delete organization submittals" (duplicate DELETE)

**Organizations** - Removed 4 policies:
- ❌ "Allow public to view organizations" (SELECT)
- ❌ "Allow public to insert organizations" (INSERT)
- ❌ "Allow public to update organizations" (UPDATE)
- ❌ "Allow public to delete organizations" (DELETE)

#### 3. Created 12 New Strict Policies (Lines 69-167)

**Projects** (4 policies):
- ✅ `projects_select_org_scoped` - SELECT only if user is org member
- ✅ `projects_insert_org_scoped` - INSERT only into user's org
- ✅ `projects_update_org_scoped` - UPDATE only in user's org
- ✅ `projects_delete_org_scoped` - DELETE only from user's org

**Submittals** (4 policies):
- ✅ `submittals_select_org_scoped` - SELECT only if user is org member
- ✅ `submittals_insert_org_scoped` - INSERT only into user's org
- ✅ `submittals_update_org_scoped` - UPDATE only in user's org
- ✅ `submittals_delete_org_scoped` - DELETE only from user's org

**Organizations** (4 policies):
- ✅ `organizations_select_own_org` - SELECT only own organization
- ✅ `organizations_insert_authenticated` - INSERT allowed for new org creation (sign-up flow)
- ✅ `organizations_update_own_org` - UPDATE only own organization
- ✅ `organizations_delete_own_org` - DELETE only own organization

---

## How to Apply This Migration

### Option 1: Supabase CLI (Recommended)
```bash
# Navigate to project root
cd /path/to/submit-manager

# Run the migration
supabase db push scripts/021_tighten_rls_security.sql
```

### Option 2: Supabase Dashboard (SQL Editor)
1. Go to Supabase Dashboard → SQL Editor
2. Open `scripts/021_tighten_rls_security.sql`
3. Copy the entire contents
4. Paste into SQL Editor
5. Click "Run"

### Option 3: Direct psql Connection
```bash
psql $POSTGRES_URL -f scripts/021_tighten_rls_security.sql
```

---

## Verification Steps

After applying the migration, verify the security posture:

### 1. Check RLS is Enabled
```sql
SELECT tablename, rowsecurity 
FROM pg_tables 
WHERE schemaname = 'public' 
  AND tablename IN ('projects', 'submittals', 'organizations');
```
**Expected**: All rows should show `rowsecurity = true`

### 2. List Active Policies
```sql
SELECT schemaname, tablename, policyname, cmd 
FROM pg_policies 
WHERE schemaname = 'public' 
  AND tablename IN ('projects', 'submittals', 'organizations')
ORDER BY tablename, cmd;
```
**Expected**: Should see 12 policies with names ending in `_org_scoped` or `_own_org`

### 3. Test Cross-Organization Access (Should Fail)
```sql
-- As User A (org 1), try to access another org's projects
SELECT * FROM projects 
WHERE organization_id != (
  SELECT organization_id FROM user_profiles WHERE id = auth.uid()
);
```
**Expected**: `0 rows` (user cannot see other org's data)

### 4. Test Own Organization Access (Should Work)
```sql
-- As User A, access own org's projects
SELECT * FROM projects 
WHERE organization_id = (
  SELECT organization_id FROM user_profiles WHERE id = auth.uid()
);
```
**Expected**: Returns all projects in user's organization

---

## Impact on Application Behavior

### ✅ No Breaking Changes Expected

The application code already filters by `organization_id` in most places:
- **Dashboard** (`components/dashboard/content.tsx` line 172): Already queries `.eq("organization_id", orgId)`
- **Projects List** (`components/dashboard/projects.tsx` line 93): Already queries `.eq("organization_id", orgId)`
- **Project Detail** (`components/dashboard/project-detail.tsx`): Submittals are scoped via project, which is org-scoped

### ✅ Enhanced Security

Now RLS enforces organization scoping at the database level, preventing:
- Accidental cross-org queries in future code changes
- SQL injection attempts to access other organizations
- Developer mistakes bypassing client-side filters

### ⚠️ Minor Performance Impact

The `is_org_member()` function adds a small overhead:
- Joins `user_profiles` table on every policy check
- Mitigated by function being marked `STABLE` (PostgreSQL can cache result per transaction)
- Existing indexes on `user_profiles(id)` and `user_profiles(organization_id)` help performance

---

## Rollback Plan

If issues arise, the migration can be rolled back:

```sql
-- Rollback: Re-enable permissive policies (NOT RECOMMENDED for production)

-- Drop strict policies
DROP POLICY IF EXISTS "projects_select_org_scoped" ON public.projects;
DROP POLICY IF EXISTS "projects_insert_org_scoped" ON public.projects;
DROP POLICY IF EXISTS "projects_update_org_scoped" ON public.projects;
DROP POLICY IF EXISTS "projects_delete_org_scoped" ON public.projects;

DROP POLICY IF EXISTS "submittals_select_org_scoped" ON public.submittals;
DROP POLICY IF EXISTS "submittals_insert_org_scoped" ON public.submittals;
DROP POLICY IF EXISTS "submittals_update_org_scoped" ON public.submittals;
DROP POLICY IF EXISTS "submittals_delete_org_scoped" ON public.submittals;

-- Re-create permissive policies (WARNING: INSECURE)
CREATE POLICY "Allow public to view all projects"
  ON public.projects FOR SELECT USING (true);

CREATE POLICY "Allow public to view all submittals"
  ON public.submittals FOR SELECT USING (true);

-- Drop helper function
DROP FUNCTION IF EXISTS public.is_org_member(uuid);
```

---

## Next Steps

### Recommended Follow-Ups

1. **Add Role-Based Access Control (RBAC)**
   - Extend `user_profiles` to include `role` column (already exists: Admin, Manager, Member, Viewer)
   - Modify policies to restrict UPDATE/DELETE to Admin/Manager roles only
   - Example: `AND (SELECT role FROM user_profiles WHERE id = auth.uid()) IN ('Admin', 'Manager')`

2. **Audit Logging**
   - Consider adding triggers to log sensitive operations (project/submittal deletion)
   - Use Supabase's audit logs or create custom `audit_log` table

3. **Performance Monitoring**
   - Monitor query performance after migration
   - Add indexes if needed: `CREATE INDEX idx_user_profiles_org_user ON user_profiles(organization_id, id);`

4. **Update Documentation**
   - Update `docs/DATA_MODEL_AND_RLS.md` to reflect new policies
   - Update `docs/V0_BACKEND_WORKFLOW.md` with new RLS patterns

---

## Summary

### Policies Removed: 20
- 8 from `projects` (permissive + duplicates)
- 8 from `submittals` (permissive + duplicates)
- 4 from `organizations` (permissive)

### Policies Created: 12
- 4 for `projects` (strict org-scoped)
- 4 for `submittals` (strict org-scoped)
- 4 for `organizations` (restricted to own org)

### Security Posture: ✅ Hardened
- No cross-organization data access possible
- All operations enforce organization membership
- Consistent security model using helper function

### Application Impact: ✅ No Breaking Changes
- Existing app code already filters by organization
- RLS now provides defense-in-depth at database level

---

**Migration Author**: v0  
**Date**: 2025  
**Status**: Ready to Apply  
**Risk Level**: Low (application already implements org filtering)
