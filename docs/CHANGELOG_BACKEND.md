# Backend Changelog

This file tracks all backend changes made to Submit Manager, particularly those made via v0. Each entry includes the date, a short title, and bullet points explaining what changed and why.

---

## 2025-02-01 - Codebase Cleanup & Minimal Document UI Integration

**Summary**: Audited codebase against backend docs, confirmed no legacy file systems exist, added minimal document list UI for Stage 2 prep.

**Changes**:
- **Created `components/dashboard/document-list.tsx`** - Reusable component to display submittal documents (read-only)
- **Modified `components/dashboard/submittal-dialog.tsx`** - Added "Documents" section in edit mode only
- **Confirmed zero legacy file systems** - No third-party cloud provider code found (AWS/S3/Cloudinary/etc)

**Why**: Backend file storage (migrations 023/024 + server actions) was complete but had no UI surface. Minimal document list prepares for Stage 2 upload/management UI without changing existing layouts.

**Impact**: No behavior changes to existing features. Documents now visible when editing submittals (if any exist). See `docs/CODEBASE_CLEANUP_SUMMARY.md`.

---

## 2025-01-31 - RLS Security Hardening Migration Applied

**Summary**: Successfully applied strict organization-scoped Row Level Security policies to eliminate cross-organization data access vulnerability.

**Changes**:
- **Executed `scripts/021_tighten_rls_security.sql`** on production Supabase database
- **Created `is_org_member(target_org_id uuid)` helper function** - Centralized security function with SECURITY DEFINER privilege for consistent org membership checks across all policies
- **Removed 6 permissive policies** that allowed cross-organization data leaks:
  - `organizations` table: Dropped "Allow public to view/insert/update/delete organizations" (4 policies)
  - `projects` table: Dropped "Allow public to view all projects" SELECT policy
  - `submittals` table: Dropped "Allow public to view all submittals" SELECT policy
- **Created 12 strict organization-scoped policies**:
  - `organizations`: 4 policies (SELECT/INSERT/UPDATE/DELETE) - Users can only access their own organization
  - `projects`: 4 policies (SELECT/INSERT/UPDATE/DELETE) - Uses `is_org_member()` for organization scoping
  - `submittals`: 4 policies (SELECT/INSERT/UPDATE/DELETE) - Uses `is_org_member()` for organization scoping

**Why**: 
- Before this migration, ANY authenticated user could read ALL projects and submittals across ALL organizations via permissive "Allow public to view all" policies
- These policies were created in early development and never properly removed when organization-scoped policies were added
- The permissive and restrictive policies coexisted, with PostgreSQL allowing access if ANY policy permitted it

**Impact**:
- **Security**: Database now enforces organization isolation at the RLS layer - users CANNOT access other orgs' data even if application code has bugs
- **Application compatibility**: No breaking changes - application already filters by `organization_id` in queries, this adds defense-in-depth
- **Performance**: Minimal impact - `is_org_member()` function is STABLE (cacheable per transaction) and indexed lookups are fast
- **Verification completed**: All 12 new policies confirmed active, helper function confirmed with SECURITY DEFINER privilege

**Testing recommendations**:
- Verify Dashboard loads submittals correctly
- Verify Projects page loads projects correctly
- Verify Project Detail views load submittals correctly
- Attempt to manually query other organizations' data via direct database access (should be denied)

---

## 2025-01-31 - Final RLS Hardening: Removed {public} Policies and Secured Function

**Summary**: Completed RLS security hardening by removing duplicate {public} role policies and securing the is_org_member() function against search_path attacks.

**Changes**:
- **Executed `scripts/022_remove_public_policies_secure_function.sql`** on production Supabase database
- **Removed 8 duplicate {public} role policies** from projects and submittals tables:
  - `projects`: Dropped 4 "Allow users to..." {public} policies (SELECT/INSERT/UPDATE/DELETE)
  - `submittals`: Dropped 4 "Allow users to..." {public} policies (SELECT/INSERT/UPDATE/DELETE)
- **Secured `is_org_member()` function** against privilege escalation:
  - Added `SET search_path = public, pg_temp` to prevent malicious schema injection
  - Revoked PUBLIC execute permission
  - Granted EXECUTE only to authenticated role
- **Verified final state**:
  - All 3 tables now have exactly 4 {authenticated} policies each (12 total)
  - Zero {public} policies remain
  - Function confirmed as SECURITY DEFINER + STABLE + fixed search_path

**Why**: 
- After migration 021, duplicate policies existed - both {public} and {authenticated} roles for the same operations
- PostgreSQL's RLS allows access if ANY policy grants it, so the less restrictive {public} policies were being applied
- The {public} role policies were older, less secure versions that were never properly deprecated
- SECURITY DEFINER functions without SET search_path can be exploited via malicious schema injection attacks

**Technical Details - Search Path Attack**:
- SECURITY DEFINER functions run with the privileges of the function owner (usually postgres)
- Without `SET search_path`, an attacker can create malicious objects (tables, functions) in a schema that appears earlier in the search path
- The SECURITY DEFINER function might then call the attacker's malicious code with elevated privileges
- Setting `search_path = public, pg_temp` ensures only trusted schemas are searched

**Impact**:
- **Security**: Function now immune to search_path privilege escalation attacks
- **Consistency**: Only one set of policies ({authenticated}) applies, eliminating ambiguity
- **Application compatibility**: No breaking changes - app behavior unchanged
- **Performance**: Negligible - same number of policy evaluations, slightly faster search_path resolution

**Verification Completed**:
- Confirmed 0 {public} policies on projects, submittals, organizations tables
- Confirmed 4 {authenticated} policies on each table (12 total)
- Confirmed is_org_member() has SECURITY DEFINER + STABLE + SET search_path
- Confirmed function EXECUTE privilege granted only to authenticated role

---

## 2025-02-01 - File Storage Foundation (Backend Only)

**Summary**: Created organization-scoped document storage backend with Supabase Storage + metadata table + signed URLs.

**Changes**:
- **scripts/023_create_documents_table.sql**: `documents` table (12 cols, 5 indexes, RLS org-scoped, trigger)
- **scripts/024_create_storage_bucket.sql**: `submittal-files` bucket (private, 50MB, allowed MIME types, 4 policies)
- **lib/actions/documents.ts**: Server actions (registerDocument, getSignedDownloadUrl, listSubmittalDocuments, deleteDocument) with Zod validation

**Security**: RLS + storage policies + signed URLs enforce org isolation. No public access, MIME-type allowlist, 50MB limit.

**Path Convention**: `org/{org_id}/submittal/{submittal_id}/{doc_id}/{filename}`

**Status**: Backend complete, ready for UI integration. See `docs/FILE_STORAGE.md` for quick reference.

---

## 2025-01-28 - Initial Documentation Pass

**Summary**: Created comprehensive backend documentation without changing any code behavior.

**Changes**:
- Created `docs/` folder structure for internal backend documentation
- Wrote `PROJECT_OVERVIEW.md` - High-level app description and user flows
- Wrote `BACKEND_ARCHITECTURE.md` - Stack summary, auth flow, middleware design, data fetching patterns
- Wrote `DATA_MODEL_AND_RLS.md` - Complete database schema documentation with RLS analysis
- Wrote `V0_BACKEND_WORKFLOW.md` - Instructions for future v0 runs when modifying backend
- Wrote `CHANGELOG_BACKEND.md` (this file) - Chronological log of backend changes

**Key Findings Documented**:
- ⚠️ **Security risk**: Public SELECT policies on `projects` and `submittals` tables allow cross-org data access
- ⚠️ **Data integrity issue**: Submittals have dual project identifiers (`project` name + `project_id` UUID), with `project_id` nullable on old records
- ⚠️ **Denormalized data**: `projects.total` and `projects.overdue` columns are manually maintained and can drift out of sync
- ⚠️ **Repeated queries**: Organization ID lookup pattern repeated in every major component (Dashboard, Projects, Project Detail)
- ⚠️ **Fragile filtering**: Project Detail view queries submittals by project name instead of project_id foreign key

**No Code Changes**: This was a documentation-only pass. All findings are recorded for future action.

---

## Prior to 2025-01-28 - Undocumented Changes

The following changes were made before systematic changelog tracking began. This is a best-effort reconstruction based on code inspection.

### Recently Added Features (Approximate Timeline)

**Account Setup Step**:
- Added `/auth/account-setup` page after organization setup
- Collects: first_name, last_name, phone_number, job_title, department, timezone
- User flow now: Sign Up → Org Setup → Account Setup → Dashboard

**Password Change Functionality**:
- Added "Change Password" section in Settings → Data & Privacy tab
- Validates current password before allowing update
- Uses `supabase.auth.updateUser({ password })` for password change
- Includes password visibility toggles on all three fields

**Unified DatePicker Component**:
- Created `components/ui/date-picker.tsx` to replace native HTML date inputs
- Uses react-day-picker Calendar with Popover
- Includes year selection grid (clickable decade navigation)
- Integrated navigation arrows (previous/next month)
- Consistent "MMM dd, yyyy" display format while maintaining YYYY-MM-DD internal format

**Date Calculation Helpers**:
- Created `lib/utils/date-helpers.ts` with three core functions:
  - `calculateDueDate(anchor_date, lead_time)` - Subtracts lead time days from anchor date
  - `calculateDaysUntilDue(dueDate)` - Returns days until/past due (negative = overdue)
  - `formatDate(date)` - Returns "Jan 15, 2026" format
- Fixed due date calculation: Now correctly **subtracts** lead time (was adding before)

**Dashboard Organization Scoping**:
- Updated Dashboard submittal query to explicitly filter by `organization_id`
- Added project matching by both `project` name and `project_id` to handle legacy data
- KPI cards now calculate from org-scoped submittal data
- Enhanced empty state messages to show contextual info

**Submittal Dialog Unification**:
- Created `components/dashboard/submittal-dialog.tsx` for both create and edit modes
- Removed duplicate form logic from Dashboard content.tsx
- Both Dashboard and Project Detail now use the same dialog component
- Lead time field allows empty input (displays as empty, submits as 0)
- Date validation prevents submission without valid anchor_date

**Team Management Role Assignment**:
- Organization creator automatically assigned "Admin" role during setup
- Stored in `user_profiles.role` field
- Roles supported: Admin, Manager, Member, Viewer

**Middleware Auth Cleanup**:
- Removed commented-out dev-only auth bypass code
- Removed confusing warning comments about bypass
- Consolidated duplicate `user_profiles` queries in middleware
- Auth now runs consistently in both dev and production

**Project Detail Optimized Refresh**:
- Added `loadSubmittals()` function that only refetches submittals (not full project data)
- Refresh button uses `loadSubmittals()` instead of `fetchProjectData()`
- Summary cards show loading state (opacity + spinner) during refresh
- Created `StatCard` component for consistent loading animation

**Delete Confirmation Dialogs**:
- Added "Are you sure?" confirmation dialog before deleting submittals
- Dialog shows submittal title in confirmation message
- Cancel/Delete buttons for user choice

### Known Technical Debt (Not Yet Fixed)

**Still Using Project Name Filtering**:
- Project Detail view queries submittals by `project` name, not `project_id`
- Risk: If project name changes, submittals won't appear
- Workaround: Some components check both name and ID

**No Shared Organization Hook**:
- Every component separately queries for organization_id
- Should create `useOrganization()` hook with caching (SWR or React Query)

**RLS Policies Too Permissive**:
- Public SELECT policies still exist on projects and submittals
- Should be removed and replaced with org-scoped policies only

**Denormalized Counts Not Maintained**:
- `projects.total` and `projects.overdue` columns exist but drift out of sync
- Either add database triggers or remove these columns

**Timezone Support Incomplete**:
- User profiles and projects store timezone but it's not used in date formatting
- Either implement timezone-aware dates or remove the fields

---

## Future Entries

New entries should be added above this line with the following format:

```
## YYYY-MM-DD - Short Title

**Summary**: One-sentence description of the change

**Changes**:
- Bullet point 1
- Bullet point 2

**Why**: 
- Reason for the change
- What problem it solves

**Impact**:
- What components were modified
- Any breaking changes
- Areas to test
```

---

## Maintenance Note

This changelog should be updated by v0 **after every backend change**, no matter how small. This includes:
- Database schema changes
- New Supabase queries or data access patterns
- Auth/middleware modifications
- New utility functions
- Type definition changes
- RLS policy updates

Even "obvious" changes should be logged—future v0 runs need context to avoid breaking things.
