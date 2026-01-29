# v0 Backend Workflow Guide

This document provides instructions for future v0 runs when modifying backend logic in the Submit Manager application.

---

## Before Making Any Backend Changes

### 1. Read These Docs First
- `PROJECT_OVERVIEW.md` - Understand the app's purpose and user flows
- `BACKEND_ARCHITECTURE.md` - Understand auth, middleware, and data fetching patterns
- `DATA_MODEL_AND_RLS.md` - Understand table structure and relationships

### 2. Understand the Current State
- Use Glob/Grep to find all places where similar logic exists
- Check for existing utility functions before creating new ones
- Look for patterns in how other components handle the same use case

### 3. Check Integration Status
- Run `GetOrRequestIntegration` to see current Supabase schema and RLS policies
- Verify environment variables are set correctly
- Confirm which tables and columns actually exist in the database

---

## When Adding Backend Logic: Always Do This

### ✅ DO: Follow Organization Scoping Pattern

Every query that touches multi-tenant data (projects, submittals) **MUST** filter by `organization_id`:

```typescript
// ✅ CORRECT - Org-scoped query
const { data: submittals } = await supabase
  .from("submittals")
  .select("*")
  .eq("organization_id", organizationId)

// ❌ WRONG - Missing org filter (data leak!)
const { data: submittals } = await supabase
  .from("submittals")
  .select("*")
```

**Exception**: Queries to `user_profiles` where `id = auth.uid()` are already scoped by RLS and don't need org filtering.

### ✅ DO: Get Organization ID Consistently

Use this pattern when a component needs to know the user's organization:

```typescript
const { data: { user }, error: userError } = await supabase.auth.getUser()
if (!user) {
  throw new Error("User not authenticated")
}

const { data: profile, error: profileError } = await supabase
  .from("user_profiles")
  .select("organization_id")
  .eq("id", user.id)
  .single()

if (!profile?.organization_id) {
  throw new Error("No organization found")
}

const organizationId = profile.organization_id
```

**Future improvement**: Create a shared `useOrganization()` hook to avoid this repetition.

### ✅ DO: Use Shared Date Utilities

Never inline date calculations. Always use the helpers in `lib/utils/date-helpers.ts`:

```typescript
import { calculateDueDate, calculateDaysUntilDue, formatDate } from "@/lib/utils/date-helpers"

// Calculate when a submittal is due
const dueDate = calculateDueDate(submittal.anchor_date, submittal.lead_time)

// Calculate days remaining (positive = future, negative = overdue)
const daysUntil = calculateDaysUntilDue(dueDate)

// Format for display
const formattedDate = formatDate(dueDate) // "Jan 15, 2026"
```

**Key formula**: `due_date = anchor_date - lead_time days`

### ✅ DO: Match TypeScript Types to Database Schema

Types in `lib/types/*.ts` should exactly match Supabase column names (snake_case):

```typescript
// ✅ CORRECT - Matches database
export interface SubmittalType {
  id: string
  organization_id: string
  project: string
  project_id: string | null
  title: string
  anchor_date: string
  lead_time: number
  due_date: string | null
  status: string
  created_at: string
}

// ❌ WRONG - Doesn't match database
export interface SubmittalType {
  id: string
  organizationId: string  // Wrong - use snake_case
  projectName: string     // Wrong - database column is "project"
  anchorDate: Date        // Wrong - database returns string, convert later
}
```

### ✅ DO: Handle Dual Project Identifiers

Submittals have BOTH `project` (name string) and `project_id` (UUID). Always check both when filtering:

```typescript
// ✅ CORRECT - Handles legacy data
const matchesProject = 
  selectedProject === "all" || 
  submittal.project === selectedProject ||
  submittal.project_id === selectedProject

// ❌ WRONG - Misses submittals with only project name
const matchesProject = submittal.project_id === selectedProject
```

**Why**: Old submittals have `project_id = null`, only `project` name is populated.

### ✅ DO: Use Server Actions for Mutations

For INSERT/UPDATE/DELETE operations, prefer Server Actions over client-side Supabase calls:

```typescript
// app/actions/submittal-actions.ts
"use server"

import { createServerClient } from "@/lib/supabase/server"

export async function createSubmittal(data: SubmittalInput) {
  const supabase = await createServerClient()
  
  // Server-side validation
  if (!data.title || !data.anchor_date) {
    return { error: "Missing required fields" }
  }
  
  const { data: submittal, error } = await supabase
    .from("submittals")
    .insert(data)
    .select()
    .single()
  
  if (error) return { error: error.message }
  return { data: submittal }
}
```

Then call from client:
```typescript
import { createSubmittal } from "@/app/actions/submittal-actions"

const result = await createSubmittal(formData)
if (result.error) {
  // Handle error
}
```

---

## When Adding Backend Logic: Never Do This

### ❌ NEVER: Query Without Organization Filtering

```typescript
// ❌ NEVER DO THIS - Exposes all orgs' data
const { data } = await supabase.from("submittals").select("*")

// ❌ NEVER DO THIS - Filtering only by project allows cross-org access
const { data } = await supabase
  .from("submittals")
  .select("*")
  .eq("project_id", projectId)  // Missing organization_id check!
```

Even though RLS policies should prevent this, **explicit filtering is required** because public SELECT policies currently exist (security gap).

### ❌ NEVER: Store Calculated Values Without Keeping Them in Sync

The `submittals.due_date` column is a **stored calculated value**. If you update `anchor_date` or `lead_time`, you **MUST** also update `due_date`:

```typescript
// ✅ CORRECT - Updates both source and calculated field
await supabase
  .from("submittals")
  .update({
    anchor_date: newAnchorDate,
    lead_time: newLeadTime,
    due_date: calculateDueDate(newAnchorDate, newLeadTime),
  })
  .eq("id", submittalId)

// ❌ WRONG - Leaves due_date stale
await supabase
  .from("submittals")
  .update({
    anchor_date: newAnchorDate,
    lead_time: newLeadTime,
    // Missing due_date update!
  })
  .eq("id", submittalId)
```

**Future improvement**: Make `due_date` a generated column in the database, or remove it entirely.

### ❌ NEVER: Use `alert()` for User Feedback

```typescript
// ❌ NEVER DO THIS
alert("Project created successfully!")

// ✅ DO THIS - Use toast notifications (future) or state-based messages
setSuccessMessage("Project created successfully!")
```

### ❌ NEVER: Filter Projects/Submittals by Name Only

```typescript
// ❌ WRONG - Project names aren't unique, can change
const { data } = await supabase
  .from("submittals")
  .select("*")
  .eq("project", projectName)

// ✅ CORRECT - Use UUID foreign key
const { data } = await supabase
  .from("submittals")
  .select("*")
  .eq("project_id", projectId)
  
// ✅ ALSO CORRECT - Check both for legacy compatibility
const { data } = await supabase
  .from("submittals")
  .select("*")
  .or(`project.eq.${projectName},project_id.eq.${projectId}`)
```

### ❌ NEVER: Expose Internal Docs to Frontend

These documentation files in `docs/` are **backend-only**. Never:
- Create API routes that serve these files
- Import them into React components
- Include them in any bundled code
- Reference them in user-facing UI

---

## Where to Put New Backend Code

### New Supabase Queries

**One-off queries in components**: Keep inline if used once
**Reused queries**: Extract to data access functions

```typescript
// lib/data-access/submittals.ts
import { createServerClient } from "@/lib/supabase/server"

export async function getSubmittalsForOrg(organizationId: string) {
  const supabase = await createServerClient()
  
  const { data, error } = await supabase
    .from("submittals")
    .select("*")
    .eq("organization_id", organizationId)
    .order("due_date", { ascending: true })
  
  if (error) throw error
  return data
}
```

### New Utility Functions

**Date/time helpers**: `lib/utils/date-helpers.ts`
**String formatting**: `lib/utils/formatters.ts`
**Validation**: `lib/utils/validators.ts`
**General utilities**: `lib/utils/index.ts` or create new file

### New Types

**Database entity types**: `lib/types/[entity].ts`
- Example: `lib/types/submittal.ts`, `lib/types/project.ts`

**Form input types**: Define in the component file or `lib/types/forms.ts`

**Shared types**: `lib/types/index.ts` for exports

### New Server Actions

**Organization in `/app/actions/`**:
- `submittal-actions.ts` - Submittal CRUD
- `project-actions.ts` - Project CRUD
- `team-actions.ts` - Team member management
- `org-actions.ts` - Organization settings

Always mark with `"use server"` directive at the top.

---

## Keeping Dashboard and Project Views Consistent

### Problem

Dashboard (`/dashboard`) and Project Detail (`/projects/[id]`) both display submittals, but use different data sources:
- **Dashboard**: Queries all org submittals, filters client-side
- **Project Detail**: Queries only project submittals

### Consistency Rules

1. **Use the same date calculation**
   - Both should call `calculateDueDate(anchor_date, lead_time)`
   - Both should call `calculateDaysUntilDue(dueDate)` for days remaining

2. **Use the same status badges**
   - Import `SubmittalStatusBadge` component from `components/dashboard/` (or extract to `components/ui/`)
   - Don't create duplicate badge logic

3. **Use the same filtering logic**
   - If adding a new filter type (e.g., by assignee), add it to both views
   - Keep the project name/ID dual-check in both places

4. **Use the same table columns**
   - Due Date, Title, Status, Days Until Due, Project Name (on Dashboard only)
   - Don't add columns to one view without considering the other

### Recommended Refactor (Future)

Create a shared hook:
```typescript
// hooks/use-submittals.ts
export function useSubmittals(options: {
  organizationId: string
  projectId?: string
}) {
  // Centralized fetching, filtering, and date calculation
  // Both Dashboard and Project Detail call this
}
```

---

## Database Migrations

### When You Need a Migration

- Adding/removing columns
- Changing column types
- Adding indexes
- Modifying RLS policies
- Backfilling data

### How to Create Migration

1. Write SQL in `scripts/XXX_description.sql` (numbered sequentially)
2. Use Supabase SQL editor or local CLI to run it
3. Document in `CHANGELOG_BACKEND.md`

**Example**:
```sql
-- scripts/005_backfill_project_ids.sql

-- Backfill submittals.project_id from submittals.project name
UPDATE submittals
SET project_id = projects.id
FROM projects
WHERE submittals.project = projects.name
  AND submittals.project_id IS NULL;

-- Make project_id NOT NULL after backfill
ALTER TABLE submittals
ALTER COLUMN project_id SET NOT NULL;
```

### Testing Migrations

1. Test in development Supabase project first
2. Verify with `SELECT` queries that data is correct
3. Check that app still works after migration
4. Document any breaking changes

---

## Error Handling Conventions

### Server-Side Errors

```typescript
try {
  const { data, error } = await supabase.from("table").select()
  
  if (error) {
    console.error("[v0] Database error:", error)
    throw new Error("Failed to fetch data")
  }
  
  return data
} catch (err) {
  console.error("[v0] Unexpected error:", err)
  throw err
}
```

### Client-Side Errors

```typescript
const [error, setError] = useState<string | null>(null)

try {
  const result = await serverAction()
  if (result.error) {
    setError(result.error)
    return
  }
  // Success
} catch (err) {
  setError("An unexpected error occurred")
  console.error("[v0] Client error:", err)
}

// In JSX
{error && <ErrorMessage message={error} />}
```

### Debug Logging

Use `console.log("[v0] ...")` prefix for debug statements:
```typescript
console.log("[v0] Fetching submittals for org:", organizationId)
console.log("[v0] Calculated due date:", dueDate)
```

**Important**: Remove debug logs before finalizing changes (or clearly mark as intentional logging).

---

## For Future v0 Runs

### When You Modify Backend Logic

**Before writing code**:
1. Read `PROJECT_OVERVIEW.md`, `BACKEND_ARCHITECTURE.md`, and `DATA_MODEL_AND_RLS.md`
2. Search for existing similar code patterns (Glob/Grep)
3. Check current Supabase schema with `GetOrRequestIntegration`
4. Plan changes to avoid breaking existing functionality

**While writing code**:
1. Follow the conventions in this document
2. Always filter by `organization_id` for multi-tenant data
3. Use shared utilities from `lib/utils/` and `lib/types/`
4. Add error handling and validation
5. Use `console.log("[v0] ...")` for debugging

**After writing code**:
1. Test that organization scoping works (data doesn't leak across orgs)
2. Test that date calculations are correct
3. Test that both Dashboard and Project Detail views still work
4. Remove debug `console.log` statements

**Update documentation**:
1. Update `BACKEND_ARCHITECTURE.md` if you changed middleware, auth, or major data flow
2. Update `DATA_MODEL_AND_RLS.md` if you changed database schema or RLS policies
3. Add entry to `CHANGELOG_BACKEND.md` with:
   - Date
   - Short title
   - Bullet points explaining what changed and why

**Tell the user**:
- Summarize what you changed (2-4 sentences)
- Mention which docs you updated
- Note any known risks or areas to test

---

## Common Pitfalls to Avoid

### 1. Forgetting Organization Scoping
- **Symptom**: Data from other organizations appears in queries
- **Fix**: Always `.eq("organization_id", orgId)` on multi-tenant tables

### 2. Using Only `project` Name Instead of `project_id`
- **Symptom**: Submittals disappear when project is renamed
- **Fix**: Check both `project` AND `project_id` when filtering

### 3. Calculating Dates Inconsistently
- **Symptom**: Dashboard and Project Detail show different due dates
- **Fix**: Use `calculateDueDate()` from date-helpers.ts everywhere

### 4. Not Handling `project_id = null`
- **Symptom**: Old submittals don't appear in project views
- **Fix**: Check both `project_id` and `project` name in queries

### 5. Modifying Middleware Without Testing Auth Flow
- **Symptom**: Users get logged out or redirected incorrectly
- **Fix**: Test sign-in → org setup → dashboard → project detail flow after changes

### 6. Changing Types Without Updating All Usages
- **Symptom**: TypeScript errors in multiple files
- **Fix**: Use "Find All References" in editor before changing shared types

### 7. Adding New Filters Only to Dashboard or Project Detail
- **Symptom**: Inconsistent UX between views
- **Fix**: Add new filters/columns to both views at the same time

---

## Quick Reference: Key Functions & Patterns

### Get Current User's Organization
```typescript
const { data: { user } } = await supabase.auth.getUser()
const { data: profile } = await supabase
  .from("user_profiles")
  .select("organization_id")
  .eq("id", user.id)
  .single()
const orgId = profile.organization_id
```

### Query Submittals (Org-Scoped)
```typescript
const { data: submittals } = await supabase
  .from("submittals")
  .select("*")
  .eq("organization_id", organizationId)
  .order("due_date", { ascending: true })
```

### Query Submittals (Project-Scoped)
```typescript
const { data: submittals } = await supabase
  .from("submittals")
  .select("*")
  .or(`project_id.eq.${projectId},project.eq.${projectName}`)
  .order("due_date", { ascending: true })
```

### Calculate Due Date
```typescript
import { calculateDueDate, calculateDaysUntilDue } from "@/lib/utils/date-helpers"

const dueDate = calculateDueDate(submittal.anchor_date, submittal.lead_time)
const daysUntil = calculateDaysUntilDue(dueDate)
```

### Filter Submittals by Project (Handles Legacy Data)
```typescript
const filtered = submittals.filter(s => 
  selectedProject === "all" ||
  s.project === selectedProject ||
  s.project_id === selectedProject
)
```

---

## Summary

This guide ensures:
- ✅ Organization scoping is always enforced
- ✅ Date calculations are consistent
- ✅ Dual project identifiers (name + ID) are handled correctly
- ✅ Code is organized in predictable locations
- ✅ Documentation stays in sync with code changes
- ✅ Dashboard and Project Detail views remain consistent

**When in doubt**: Look for existing patterns in the codebase and follow them. Consistency is more important than "perfect" architecture.
