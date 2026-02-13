# Storage Cleanup & Upload Hardening - Implementation Summary

## Files Changed

### New Files Created (4)
1. **`scripts/026_cleanup_duplicate_documents.sql`** - Database dedupe script
2. **`lib/actions/cleanup.ts`** - Storage cleanup server action
3. **`components/dashboard/storage-cleanup.tsx`** - Cleanup UI component
4. **`docs/CLEANUP_GUIDE.md`** - Complete verification and testing guide

### Existing Files Verified (No Changes Needed)
5. **`components/dashboard/upload-queue.tsx`** - Already hardened with all required features
6. **`lib/supabase/client.ts`** - Already singleton with dev logging
7. **`lib/actions/documents.ts`** - Already single-attempt auth
8. **`lib/supabase/server.ts`** - Already correct (cookie-based server client)

---

## Part 1: Cleanup Implementation

### A) Database Dedupe Script

**File:** `scripts/026_cleanup_duplicate_documents.sql`

**What it does:**
- Identifies duplicate document metadata rows by grouping on `(submittal_id, original_filename, size_bytes)`
- Keeps only the newest row per group (highest `created_at`)
- Deletes all older duplicates in a single CTE-based DELETE statement

**How to use:**
1. Read-only verification: Run steps 1-2 to count duplicates
2. Execute cleanup: Run step 3 (the DELETE CTE)
3. Verify: Run steps 4-5 to confirm duplicates = 0

**Safety:**
- Uses `ROW_NUMBER()` OVER partitioning to deterministically keep newest
- Single DELETE statement (not a loop)
- Can be run multiple times safely (idempotent)

### B) Storage Cleanup Server Action

**File:** `lib/actions/cleanup.ts`

**What it does:**
- Lists storage objects for a submittal by prefix: `org/{orgId}/submittal/{submittalId}/`
- Compares with database document metadata
- Deletes orphaned objects (in storage but not in DB) in batches of 50
- Adds 500ms delay between batches to avoid rate limiting

**Key features:**
- ✅ Auth-protected: Only users in the org can clean their submittals
- ✅ Org verification: Validates submittal belongs to user's org
- ✅ Batch processing: 50 objects per batch with delays
- ✅ Rate limit detection: Pauses on 429 and reports progress
- ✅ Safe restart: User can re-run if rate limited (stateless)
- ✅ Server-only: Uses `"use server"` and cookie-based Supabase client
- ❌ No service role key in browser
- ❌ No RLS bypass

**How to use:**
```typescript
import { cleanupSubmittalStorage } from "@/lib/actions/cleanup"

const result = await cleanupSubmittalStorage({
  submittalId: "your-uuid-here"
})
```

### C) Storage Cleanup UI

**File:** `components/dashboard/storage-cleanup.tsx`

**What it does:**
- Provides a simple form to enter submittal ID
- Calls `cleanupSubmittalStorage()` server action
- Shows real-time progress and results
- Displays safety information to user

**Where to mount:**
```tsx
// Example: Add to settings page or dev tools section
import { StorageCleanup } from "@/components/dashboard/storage-cleanup"

export default function SettingsPage() {
  return (
    <div>
      {/* ... other settings ... */}
      <StorageCleanup />
    </div>
  )
}
```

---

## Part 2: Upload System Hardening

### Already Implemented (Verified ✅)

#### 1. UploadQueue Fingerprint Dedupe
**File:** `components/dashboard/upload-queue.tsx`
**Lines:** 66-68, 90, 285-292

**Feature:**
```typescript
function createFileFingerprint(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}:${file.type}`
}
```
- Each file gets unique fingerprint
- `seenFingerprintsRef` tracks processed files
- Duplicate files are skipped with console log

**Behavior:**
- Same file uploaded twice in same session → Skipped
- Refresh page → Cache cleared, file can be uploaded again (by design)

#### 2. In-Flight Lock
**File:** `components/dashboard/upload-queue.tsx`
**Lines:** 89, 240-243

**Feature:**
```typescript
const processingRef = useRef(false)

const processQueue = useCallback(() => {
  if (processingRef.current) return // Lock
  processingRef.current = true
  // ... process ...
  processingRef.current = false // Unlock
}, [])
```
- Prevents concurrent queue processing
- Ensures each file starts exactly once

#### 3. Retry Without New Document Row
**File:** `components/dashboard/upload-queue.tsx`
**Lines:** 305-323

**Feature:**
```typescript
const retryFile = useCallback((fileId: string) => {
  setQueuedFiles((prev) =>
    prev.map((f) => {
      if (f.id === fileId) {
        // Check max attempts
        if (f.attemptCount >= MAX_RETRY_ATTEMPTS) {
          // Block retry
          return f
        }
        // Reset to queued (keeps documentId/path)
        return { ...f, status: "queued" as const, error: undefined }
      }
      return f
    })
  )
}, [])
```
- Retry reuses existing `documentId` and `path` from first attempt
- Max 3 attempts enforced
- No new document rows created on retry

#### 4. Rate Limit Handling
**File:** `components/dashboard/upload-queue.tsx`
**Lines:** 60, 85, 142-146

**Feature:**
```typescript
const RATE_LIMIT_BACKOFF_MS = 2000

if (registerResult.error?.includes("429") || registerResult.error?.includes("Too Many")) {
  setIsRateLimited(true)
  setTimeout(() => setIsRateLimited(false), RATE_LIMIT_BACKOFF_MS)
  throw new Error("Rate limited. Please wait a moment and try again.")
}
```
- Detects 429 errors from server
- Sets `isRateLimited` flag (pauses queue)
- Shows warning banner to user
- Auto-resumes after 2 seconds

#### 5. Orphan Cleanup on Upload Failure
**File:** `components/dashboard/upload-queue.tsx`
**Lines:** 186-196

**Feature:**
```typescript
if (documentId) {
  try {
    await deleteDocument(documentId)
    console.log("[v0] Cleaned up orphan document:", documentId)
  } catch (cleanupError) {
    console.error("[v0] Failed to cleanup orphan document:", cleanupError)
  }
}
```
- If registration succeeds but upload fails
- Automatically deletes the orphaned document metadata
- Prevents database pollution

#### 6. Singleton Supabase Client
**File:** `lib/supabase/client.ts`
**Lines:** 5-6, 8-19

**Feature:**
```typescript
let browserClientInstance: SupabaseClient | null = null
let clientCreationCount = 0

export function createClient() {
  if (browserClientInstance) {
    return browserClientInstance // Reuse
  }
  
  clientCreationCount++
  console.log(`[v0] Creating Supabase browser client (count: ${clientCreationCount})`)
  
  browserClientInstance = createSupabaseBrowserClient(...)
  return browserClientInstance
}
```
- Exactly one browser client per tab
- Prevents multiple GoTrueClient instances (429 storms)
- Dev logging tracks violations

#### 7. Single-Attempt Auth in Server Actions
**File:** `lib/actions/documents.ts`
**Lines:** 52-89

**Feature:**
```typescript
async function getCurrentUserOrganization() {
  const supabase = await createClient()
  
  // Single attempt (no retry loop)
  const { data: { user }, error } = await supabase.auth.getUser()
  
  if (error || !user) {
    throw new Error("Authentication failed")
  }
  
  // ... get org ...
}
```
- Removed retry loops that amplified auth calls
- Relies on middleware pre-validation
- Single `getUser()` call per server action

---

## Part 3: Verification Procedures

### Cleanup Checklist

**Step 1: Database dedupe**
```sql
-- Run this to see how many duplicates exist
SELECT COUNT(*) - COUNT(DISTINCT (submittal_id, original_filename, size_bytes)) as duplicate_count
FROM documents WHERE submittal_id IS NOT NULL;
```

**Step 2: Execute cleanup**
- Run `scripts/026_cleanup_duplicate_documents.sql`
- Or use the DELETE CTE directly

**Step 3: Verify no duplicates**
```sql
-- Should return 0
SELECT COUNT(*) - COUNT(DISTINCT (submittal_id, original_filename, size_bytes)) as duplicate_count
FROM documents WHERE submittal_id IS NOT NULL;
```

**Step 4: Storage cleanup**
- For each submittal, run:
  ```typescript
  await cleanupSubmittalStorage({ submittalId: "uuid" })
  ```
- Or use the StorageCleanup UI component

**Step 5: Verify storage matches database**
- Check Supabase Storage UI
- Count objects per submittal
- Compare with:
  ```sql
  SELECT submittal_id, COUNT(*) FROM documents 
  GROUP BY submittal_id;
  ```

### Upload Test Procedures

**Test 1: Upload 2 files once**
- Expected: Exactly 2 document rows, 2 storage objects
- Verify: No duplicates in DB or storage

**Test 2: Upload same file twice (same session)**
- Expected: Console log shows "Skipping duplicate file"
- Verify: No new document row or storage object

**Test 3: Refresh page, upload same file**
- Expected: File uploads successfully (cache cleared)
- Verify: New document row created (by design - explicit user action)

**Test 4: Concurrent upload of 10 files**
- Expected: Max 3 active uploads at once
- Verify: All 10 eventually succeed, no duplicates

**Test 5: Failed upload cleanup**
- Expected: Orphan document metadata deleted automatically
- Verify: No orphaned rows in database

---

## Part 4: Safety Confirmation

### RLS Status
**No changes made to RLS policies.**

Existing policies remain active:
```sql
-- documents table
CREATE POLICY "documents_select_org_scoped" ON documents FOR SELECT ...;
CREATE POLICY "documents_insert_org_scoped" ON documents FOR INSERT ...;
CREATE POLICY "documents_update_org_scoped" ON documents FOR UPDATE ...;
CREATE POLICY "documents_delete_org_scoped" ON documents FOR DELETE ...;
```

All policies enforce `organization_id = current_organization_id()`.

### Service Role Key
**Not used in any client-side code.**

Verification:
```bash
grep -r "SERVICE_ROLE" --include="*.ts" --include="*.tsx" components/ lib/
```

Expected results:
- ❌ Zero matches in `components/` (client code)
- ❌ Zero matches in `lib/supabase/client.ts` (browser client)
- ✅ Only appears in `.env` and server-only context

### Auth Protection
**All cleanup operations require authentication.**

`lib/actions/cleanup.ts`:
1. ✅ Uses `"use server"` directive
2. ✅ Calls `createClient()` from `lib/supabase/server` (cookie-based)
3. ✅ Verifies user authentication before any operation
4. ✅ Validates org membership before accessing submittal
5. ✅ Scopes all queries to user's organization

---

## Summary

### What Was Fixed
1. ✅ Database duplication → SQL script to dedupe
2. ✅ Storage duplication → Server action to remove orphans
3. ✅ Upload system → Already hardened (verified)
4. ✅ Supabase client → Already singleton (verified)
5. ✅ Auth storms → Already fixed (verified)

### How Duplication is Prevented Going Forward
1. **Fingerprint dedupe** → Blocks same file in same session
2. **In-flight lock** → Prevents concurrent queue processing
3. **Retry logic** → Reuses document ID (no new rows)
4. **Rate limit handling** → Pauses queue on 429
5. **Singleton client** → One Supabase instance per tab
6. **Orphan cleanup** → Auto-deletes failed uploads

### Next Steps
1. Run database dedupe script
2. Run storage cleanup for each submittal
3. Run upload tests to verify no new duplicates
4. Monitor production for 429 errors (should be eliminated)
5. Optionally mount `StorageCleanup` UI in settings for easy access

### Files to Review
- `docs/CLEANUP_GUIDE.md` - Complete step-by-step guide
- `scripts/026_cleanup_duplicate_documents.sql` - SQL dedupe script
- `lib/actions/cleanup.ts` - Storage cleanup server action
- `components/dashboard/storage-cleanup.tsx` - UI component

All implementations follow the constraints:
- ✅ No RLS changes
- ✅ No service role key in browser
- ✅ Auth-protected server actions only
- ✅ Batched operations with backoff
- ✅ Safe to run multiple times
- ✅ Minimal code changes (focus on correctness + stability)
