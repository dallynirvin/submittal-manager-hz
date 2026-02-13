# Storage Cleanup and Upload Hardening Guide

## Part 1: Cleanup Checklist

### A) Database Dedupe (Run Once)

**IMPORTANT: Read-only verification first, then cleanup**

1. **Step 1: Count duplicates (read-only)**
   ```sql
   SELECT 
     'BEFORE CLEANUP' as phase,
     COUNT(*) as total_rows,
     COUNT(*) - COUNT(DISTINCT (submittal_id, original_filename, size_bytes)) as duplicate_count
   FROM documents
   WHERE submittal_id IS NOT NULL;
   ```

2. **Step 2: Preview which files will be deleted (read-only)**
   ```sql
   SELECT 
     submittal_id,
     original_filename,
     size_bytes,
     COUNT(*) as duplicate_count,
     MIN(created_at) as oldest_created,
     MAX(created_at) as newest_created
   FROM documents
   WHERE submittal_id IS NOT NULL
   GROUP BY submittal_id, original_filename, size_bytes
   HAVING COUNT(*) > 1
   ORDER BY duplicate_count DESC
   LIMIT 50;
   ```

3. **Step 3: Execute cleanup (writes to DB)**
   - **Option A**: Run the full script `scripts/026_cleanup_duplicate_documents.sql`
   - **Option B**: Run just the DELETE statement:
   ```sql
   WITH duplicates AS (
     SELECT 
       id,
       ROW_NUMBER() OVER (
         PARTITION BY submittal_id, original_filename, size_bytes 
         ORDER BY created_at DESC
       ) as row_num
     FROM documents
     WHERE submittal_id IS NOT NULL
   )
   DELETE FROM documents
   WHERE id IN (
     SELECT id FROM duplicates WHERE row_num > 1
   );
   ```

4. **Step 4: Verify cleanup (read-only)**
   ```sql
   -- Should show duplicate_count = 0
   SELECT 
     'AFTER CLEANUP' as phase,
     COUNT(*) as total_rows,
     COUNT(*) - COUNT(DISTINCT (submittal_id, original_filename, size_bytes)) as duplicate_count
   FROM documents
   WHERE submittal_id IS NOT NULL;
   ```

### B) Storage Cleanup (Server Action)

**Prerequisites:**
- Database dedupe must be completed first
- You must be logged in as a user in the organization
- You must have a submittal ID

**Method 1: Via Cleanup Utility Page (Recommended)**
1. Navigate to `/dashboard` (or wherever the cleanup UI is mounted)
2. Find the "Storage Cleanup" section
3. Enter the submittal ID
4. Click "Clean Up Storage"
5. Wait for batch processing (may take 30-60 seconds for large submittals)
6. If rate limited, wait 2 minutes and re-run

**Method 2: Via Server Action (Advanced)**
```typescript
import { cleanupSubmittalStorage } from "@/lib/actions/cleanup"

const result = await cleanupSubmittalStorage({
  submittalId: "your-submittal-uuid-here"
})

console.log(result)
// {
//   success: true,
//   message: "Successfully deleted X orphaned storage objects",
//   objectsDeleted: X,
//   objectsRemaining: Y
// }
```

**Safety features:**
- Auth-protected (only your org)
- Batched deletes (50 objects per batch)
- 500ms delay between batches
- Rate limit detection and graceful pause
- Progress reporting on 429 errors

---

## Part 2: Verification Queries

### Database Verification

**Query 1: Count total documents and check for duplicates**
```sql
SELECT 
  COUNT(*) as total_documents,
  COUNT(DISTINCT (submittal_id, original_filename, size_bytes)) as unique_documents,
  COUNT(*) - COUNT(DISTINCT (submittal_id, original_filename, size_bytes)) as duplicates
FROM documents
WHERE submittal_id IS NOT NULL;
```
**Expected**: `duplicates = 0` after cleanup

**Query 2: List documents per submittal**
```sql
SELECT 
  submittal_id,
  COUNT(*) as document_count
FROM documents
WHERE submittal_id IS NOT NULL
GROUP BY submittal_id
ORDER BY document_count DESC;
```
**Expected**: Reasonable counts matching your uploads

**Query 3: Check for orphaned metadata (no storage object)**
```sql
-- This requires manual verification in Storage UI
-- Navigate to Supabase Dashboard > Storage > submittal-files
-- Compare object count with document count per submittal
```

### Storage Verification

**Query 4: List storage objects for a specific submittal**
1. Go to Supabase Dashboard > Storage > submittal-files
2. Navigate to `org/<org-id>/submittal/<submittal-id>/`
3. Count objects
4. Compare with database count:
   ```sql
   SELECT COUNT(*) FROM documents WHERE submittal_id = '<submittal-id>';
   ```
5. **Expected**: Storage count ≤ database count (after cleanup, they should match exactly)

---

## Part 3: Upload Test Procedures

### Test 1: Single File Upload (No Duplication)

**Procedure:**
1. Open a submittal in edit mode
2. Add 2 different files via UploadQueue (e.g., `test1.pdf`, `test2.pdf`)
3. Wait for both uploads to complete (status = "success")
4. Check database:
   ```sql
   SELECT original_filename, created_at 
   FROM documents 
   WHERE submittal_id = '<your-submittal-id>'
   ORDER BY created_at DESC 
   LIMIT 10;
   ```
5. **Expected**: Exactly 2 rows, 1 for each file

**Verification:**
- Console logs should show each file uploaded exactly once
- No "[v0] Skipping duplicate file" messages for these files
- Each file creates exactly 1 document row

### Test 2: Duplicate File Detection

**Procedure:**
1. Upload `test1.pdf` (same file from Test 1)
2. Observe console logs

**Expected behavior:**
- Console shows: `[v0] Skipping duplicate file: test1.pdf`
- No new database row created
- No storage upload attempted
- File appears briefly in queue but is not processed

**Rationale:**
- Fingerprint dedupe (`name:size:lastModified:type`) prevents duplicate uploads within the same session
- If you refresh the page, the `seenFingerprintsRef` is reset and file can be uploaded again (this is by design for explicit user action)

### Test 3: Concurrent Uploads (Rate Limit Handling)

**Procedure:**
1. Select 10 files at once
2. Observe console logs during upload
3. Watch for rate limit banner in UI

**Expected behavior:**
- Max 3 files upload concurrently (for submittal context)
- If rate limited:
  - Yellow banner appears: "Rate limited. Waiting before continuing uploads..."
  - Queue pauses for 2 seconds
  - Uploads resume automatically
- All files eventually succeed (may take 30-60 seconds)

**Verification:**
```sql
SELECT COUNT(*) FROM documents 
WHERE submittal_id = '<your-submittal-id>' 
AND created_at > NOW() - INTERVAL '5 minutes';
```
**Expected**: Count = 10 (one row per file)

### Test 4: Failed Upload Cleanup

**Procedure:**
1. Disconnect internet mid-upload (or use DevTools Network throttling)
2. Start uploading a file
3. Observe failure

**Expected behavior:**
- File status changes to "failed" with error message
- Console shows: `[v0] Cleaned up orphan document: <document-id>`
- No orphaned database row (document metadata is deleted)

**Verification:**
```sql
-- Check for orphaned documents (should be 0)
SELECT id, original_filename, created_at
FROM documents
WHERE submittal_id = '<your-submittal-id>'
AND id NOT IN (
  -- Assuming you have a way to check storage existence
  -- This is a manual check in Supabase Storage UI
);
```

### Test 5: Retry Mechanism

**Procedure:**
1. Disconnect internet
2. Upload a file (it will fail)
3. Reconnect internet
4. Click retry button on failed file
5. Observe status change to "queued" → "uploading" → "success"

**Expected behavior:**
- File retries without creating new document row
- Uses same document ID and path from first attempt
- Max 3 retry attempts allowed

**Verification:**
- Console logs show retry attempt count
- Only 1 document row created per file (even after retries)

---

## Part 4: Safety Confirmation

### RLS Check

**No RLS changes were made**. Existing policies remain:
- `documents_select_org_scoped` (SELECT)
- `documents_insert_org_scoped` (INSERT)
- `documents_update_org_scoped` (UPDATE)
- `documents_delete_org_scoped` (DELETE)

All policies enforce `organization_id = current_organization_id()`.

### Service Role Key Check

**No service role key leaked to client**. Verification:
1. Search codebase for `SUPABASE_SERVICE_ROLE_KEY`:
   ```bash
   # Should only appear in .env or server-only files
   grep -r "SERVICE_ROLE" --include="*.ts" --include="*.tsx"
   ```
2. **Expected**: Only appears in:
   - `.env` or `.env.local`
   - Server-only code (inside `lib/actions/` or API routes with `"use server"`)
   - Never in browser client code

3. Confirm cleanup action is server-only:
   - File: `lib/actions/cleanup.ts`
   - First line: `"use server"`
   - Uses `createClient()` from `@/lib/supabase/server` (cookie-based auth)
   - Protected by auth check before any operations

### Browser Client Singleton Check

**Verification:**
1. Open DevTools Console
2. Navigate to dashboard
3. Look for log: `[v0] Creating Supabase browser client (count: 1)`
4. **Expected**: Appears exactly once
5. If count > 1, a warning will appear (indicates bug)

**How it works:**
- `lib/supabase/client.ts` exports a singleton
- First call creates instance
- Subsequent calls return same instance
- Prevents multiple GoTrueClient instances (429 errors)

---

## Summary

**Files Changed:**
1. `scripts/026_cleanup_duplicate_documents.sql` - Database dedupe script
2. `lib/actions/cleanup.ts` - Storage cleanup server action
3. `docs/CLEANUP_GUIDE.md` - This guide
4. `components/dashboard/upload-queue.tsx` - Already hardened (no changes needed)
5. `lib/supabase/client.ts` - Already singleton (no changes needed)

**What was fixed:**
- ✅ Database: Dedupe script to remove duplicate document rows
- ✅ Storage: Server action to delete orphaned objects in batches
- ✅ UploadQueue: Already has fingerprint dedupe, in-flight locks, retry limits
- ✅ Supabase client: Already singleton to prevent multiple instances
- ✅ Auth: Single-attempt getUser() to avoid 429 storms

**How duplication is prevented:**
1. **Fingerprint dedupe**: Files are identified by `name:size:lastModified:type`
2. **In-flight locks**: `processingRef` prevents concurrent queue processing
3. **Retry logic**: Failed uploads retry to same document ID (no new rows)
4. **Rate limit handling**: 429 detection pauses queue with backoff
5. **Singleton client**: Single Supabase instance per tab prevents auth storms

**Next Steps:**
1. Run database dedupe script (Step A above)
2. Run storage cleanup for each submittal (Step B above)
3. Run upload tests (Part 3 above) to verify no new duplicates
4. Monitor for 429 errors (should be eliminated)
