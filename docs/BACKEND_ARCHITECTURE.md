# Backend Architecture

## Stack Summary

- **Framework**: Next.js 15.1.6 (App Router)
- **Runtime**: React 19
- **Database & Auth**: Supabase (PostgreSQL + Auth)
- **Supabase Client**: `@supabase/ssr` v0.6.2 (SSR-compatible client)
- **TypeScript**: v5.x
- **Styling**: Tailwind CSS + shadcn/ui components
- **Date Handling**: `date-fns` v4.1.0
- **Deployment**: Vercel (assumed, based on patterns)

## Authentication & Session Management

### Sign-Up Flow

1. User submits email/password to `/auth/sign-up`
2. Client calls `supabase.auth.signUp({ email, password })`
3. Supabase creates user in `auth.users` and sends confirmation email
4. On sign-in, Supabase returns session tokens (access + refresh tokens)
5. Client sets cookies via `@supabase/ssr` cookie handlers
6. Redirect to `/auth/organization-setup`

### Organization Setup Flow

1. User lands on `/auth/organization-setup` after sign-up
2. Form collects organization name
3. Server action:
   - Inserts into `organizations` table → gets `organization_id`
   - Inserts into `user_profiles` with `{ id: user.id, organization_id, role: "Admin", email }`
4. Redirect to `/auth/account-setup`

### Account Setup Flow (New Step Added Recently)

1. User lands on `/auth/account-setup` after org setup
2. Form collects: first_name, last_name, phone_number, job_title, department, timezone
3. Updates `user_profiles` with personal details
4. Redirect to `/dashboard`

### Sign-In Flow

1. User submits credentials to `/auth/sign-in`
2. Client calls `supabase.auth.signInWithPassword({ email, password })`
3. Supabase validates credentials and returns session
4. Cookies set automatically by `@supabase/ssr`
5. Middleware validates session on next request
6. Redirect to `/dashboard` (or `/auth/organization-setup` if profile incomplete)

### Session Storage

- **Storage mechanism**: HTTP-only cookies managed by `@supabase/ssr`
- **Cookie names**: `sb-<project-ref>-auth-token` and `sb-<project-ref>-auth-token-code-verifier`
- **Lifetime**: Access token ~1 hour, refresh token ~7 days (Supabase defaults)
- **Renewal**: Middleware calls `supabase.auth.getUser()` which auto-refreshes if needed

## Middleware Design

### Request Flow

```
Incoming Request
    ↓
middleware.ts (root)
    ↓
lib/supabase/middleware.ts → updateSession()
    ↓
createServerClient() with cookie handlers
    ↓
supabase.auth.getUser() — validates session, refreshes tokens if needed
    ↓
Query user_profiles table for organization_id
    ↓
Apply redirect logic:
    - No user? → /auth/sign-in
    - No organization_id? → /auth/organization-setup
    - Has org, trying to access auth pages? → /dashboard
    - Has org, accessing protected route? → Allow through
    ↓
Return response with updated cookies (setAll() handler)
```

### Middleware Files

**`middleware.ts`** (root-level)
- Matches all routes except `/_next`, `/api`, static files
- Calls `updateSession()` from `lib/supabase/middleware.ts`
- Minimal logic—just delegates to Supabase helper

**`lib/supabase/middleware.ts`** (core logic)
- **Purpose**: Session validation + route protection
- **Key function**: `updateSession(request: NextRequest): Promise<NextResponse>`
- **Steps**:
  1. Create server Supabase client with request cookies
  2. Call `getUser()` to validate session (throws if invalid)
  3. Query `user_profiles` for current user's `organization_id`
  4. Redirect rules:
     - Public paths (`/auth/sign-in`, `/auth/sign-up`) allowed without auth
     - Protected paths require valid session + organization_id
     - Auth pages redirect to `/dashboard` if user already has org
  5. Return response with `setAll()` to persist cookie updates

### Protected Routes

All routes under these paths require authentication:
- `/dashboard`
- `/projects`
- `/settings`
- `/team`

Routes under `/auth/*` are public except they redirect to `/dashboard` if user is already authenticated with an organization.

### Supabase Client Creation

**Browser Client** (`lib/supabase/client.ts`)
- Uses `createBrowserClient()` from `@supabase/ssr`
- Automatically handles cookies in the browser
- Used in all Client Components

**Server Client** (`lib/supabase/server.ts`)
- Uses `createServerClient()` with cookie handlers
- Reads from `cookies()` (Next.js headers API)
- Used in Server Components, Server Actions, Route Handlers
- Cookie handlers: `get()`, `set()`, `remove()`

**Middleware Client** (created in `updateSession()`)
- Also uses `createServerClient()` but with request/response cookie handlers
- Must call `setAll()` to persist cookie updates in the response

## Data Fetching Patterns

### Dashboard (`/dashboard`)

**Data flow on page load:**
1. Server renders `/dashboard` page.tsx (no data fetching here)
2. Client-side Dashboard component (`components/dashboard/dashboard.tsx`) renders
3. Content component (`components/dashboard/content.tsx`) mounts
4. `useEffect` calls `fetchData()`:
   - `supabase.auth.getUser()` → get current user
   - Query `user_profiles` with `.eq("id", user.id).single()` → get `organization_id`
   - Query `submittals` with `.eq("organization_id", orgId).order("due_date")` → get all org submittals
   - Query `projects` with `.eq("organization_id", orgId)` → get all org projects
   - Store in state: `submittals`, `projects`, `organizationId`

**Computed values:**
- `submittalsWithComputedDates` - Maps submittals to add `computed_due_date` field using `calculateDueDate(anchor_date, lead_time)`
- `kpiData` - Calculates counts for Active, Future, Overdue, In Fulfillment from submittals
- `filteredSubmittals` - Filters by `selectedProject`, `selectedStatus`, `dateRange`

**Filters:**
- **Project filter**: Checks both `submittal.project === project.name` AND `submittal.project_id === project.id`
- **Status filter**: Direct match on `submittal.status`
- **Date range filter**: Compares computed due_date against current date + range

**Refresh mechanism:**
- "Refresh" button calls `fetchData()` again
- Sets `isRefreshing` state to show loading indicators on KPI cards

### Projects List (`/projects`)

**Data flow:**
1. `components/dashboard/projects.tsx` mounts
2. `fetchProjects()` called in `useEffect`:
   - Query `user_profiles` with `.maybeSingle()` → get `organization_id`
   - Query `projects` with `.eq("organization_id", orgId)` → get org projects
3. For each project, calculate stats from project fields: `total`, `overdue`, `status`

**Create project flow:**
1. User fills multi-step dialog
2. `handleCreateProject()` inserts into `projects` table with:
   - `organization_id` from profile query
   - `created_by_user_id` from `auth.getUser()`
   - Form data (name, location, dates, etc.)
3. Calls `fetchProjects()` to refresh list

### Project Detail (`/projects/[id]`)

**Data flow:**
1. Page.tsx receives `params.id` from route
2. Passes `projectId={params.id}` to ProjectDetail component
3. `components/dashboard/project-detail.tsx` mounts
4. `fetchProjectData()` called in `useEffect`:
   - Query `projects` with `.eq("id", projectId).single()` → get project
   - Query `submittals` with `.eq("project", projectData.name)` → get project submittals
   - **⚠️ Known issue**: Filters by project NAME, not project_id foreign key
5. Submittals tab renders table with computed due dates

**Refresh submittals (optimized):**
- "Refresh" button calls `loadSubmittals()` instead of full `fetchProjectData()`
- Only re-queries submittals table, doesn't reload project data
- Updates `submittals` state and recalculates summary cards

### Settings (`/settings`)

**Data flow:**
1. `components/dashboard/settings.tsx` mounts
2. `fetchUserProfile()` in `useEffect`:
   - `supabase.auth.getUser()` → get current user
   - Query `user_profiles` with `.eq("id", user.id).single()` → get full profile
   - Query `organizations` with `.eq("id", profile.organization_id).single()` → get org details
3. Forms pre-populate with current values
4. Save actions call UPDATE queries on respective tables

## Known Fragile/Tricky Areas

### 1. Dashboard Submittal Filtering Logic

**Location**: `components/dashboard/content.tsx`, lines 284-322

**Complexity**: The `filteredSubmittals` useMemo has nested conditionals:
- Status matching: Direct string comparison
- Project matching: Checks BOTH `item.project` (name string) AND `item.project_id` (UUID)
- Date range matching: Multiple branches (7/30/90 days, allFuture, showAll)

**Why tricky**: 
- Submittals have duplicate project identifiers (`project` name + `project_id`)
- If a project is renamed, submittals with old `project` name won't match by name but will match by ID
- Complex date range logic makes it hard to add new filter options

**Risk**: Changes to filtering logic could break existing filters or introduce edge cases

### 2. Organization ID Fetching Pattern

**Problem**: Every major component independently queries for `organization_id`:
- Dashboard content.tsx (lines 152-167)
- Projects projects.tsx (lines 71-95)
- Middleware lib/supabase/middleware.ts (lines 51-57)

**Why fragile**:
- Duplicated code means changes must be synchronized
- If profile query fails in one place, behavior differs across components
- No shared caching—same query runs multiple times per session

**Future improvement**: Create `useOrganization()` hook with SWR/TanStack Query

### 3. Dual Project Identification (Name + ID)

**Problem**: Submittals store both:
- `project` (TEXT) - Project name as string
- `project_id` (UUID) - Foreign key to projects.id

**Why this exists**: Historical—originally only had project name, added project_id later

**Risks**:
- Project name changes break submittal associations (unless filtering also checks project_id)
- Filtering logic must check both fields everywhere
- Database has submittals with `project_id = NULL` (old data)

**Current mitigation**: All filter logic now checks both fields:
```typescript
const matchesProject = 
  selectedProject === "all" || 
  item.project === selectedProject || 
  item.project_id === selectedProject
```

### 4. Date Calculation Scattered Throughout

**Pattern**: `calculateDueDate(anchor_date, lead_time)` called in multiple places:
- Dashboard KPI calculations
- Dashboard table rendering
- Project detail table rendering
- Filtering logic

**Why fragile**:
- No single source of truth for computed due_date
- If calculation changes, must update everywhere
- Performance: Same calculation runs multiple times per submittal

**Current calculation**: `due_date = anchor_date - lead_time days`

**Storage**: Submittals table has a `due_date` column that's kept in sync on INSERT/UPDATE, but UI always recalculates

### 5. Project Detail Submittal Query Uses Name, Not ID

**Location**: `components/dashboard/project-detail.tsx`, lines 136-139, 156-160

**Current query**: `.eq("project", projectData.name)`

**Problem**: 
- Filters by TEXT name match, not by UUID foreign key
- If project name changes, submittals won't appear (even though `project_id` is correct)
- Less efficient than indexed UUID lookup

**Why not fixed yet**: Database may have submittals with `project_id = NULL` (legacy data)

**Future fix**: Always filter by `.eq("project_id", projectId)` and backfill NULL values

### 6. RLS Policies May Be Too Permissive

**Concern**: Some tables have "Allow public SELECT" policies that ignore organization boundaries

**Tables at risk**:
- `projects` - Has a public SELECT policy
- `submittals` - Has a public SELECT policy

**Current mitigation**: Application code always filters by `organization_id` explicitly

**Risk**: If a query forgets to filter by org, it could leak data across organizations

**Proper fix**: Remove public policies, replace with org-scoped policies like:
```sql
CREATE POLICY "Users can view org projects" ON projects
FOR SELECT USING (
  organization_id IN (
    SELECT organization_id 
    FROM user_profiles 
    WHERE id = auth.uid()
  )
);
```

## Conventions & Patterns

### File Organization
- `/app` - Next.js App Router pages and layouts
- `/components/dashboard` - All dashboard-related UI components
- `/components/ui` - shadcn/ui components (reusable)
- `/lib/supabase` - Supabase client creation and middleware
- `/lib/types` - TypeScript type definitions for database entities
- `/lib/utils` - Utility functions (date helpers, formatters, etc.)

### Naming Conventions
- Components: PascalCase (e.g., `Dashboard`, `ProjectDetail`)
- Files: kebab-case (e.g., `project-detail.tsx`, `date-helpers.ts`)
- Database tables: snake_case (e.g., `user_profiles`, `submittals`)
- Types: PascalCase with `Type` suffix (e.g., `SubmittalType`, `ProjectType`)

### TypeScript Types
- Database entities defined in `lib/types/*.ts`
- Match Supabase column names exactly (snake_case)
- Use `| null` for nullable columns
- Optional fields use `?` only for form inputs, not database types

### Error Handling
- Server errors: Set error state, display ErrorMessage component
- Form validation: Inline error messages below inputs
- Auth errors: Redirect to sign-in or show error toast
- Network errors: Retry button + error message
