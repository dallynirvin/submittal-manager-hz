# Storage Cleanup - Quick Reference

## One-Time Cleanup (Run Once)

### 1. Database Dedupe
```sql
-- Count duplicates first (read-only)
SELECT COUNT(*) - COUNT(DISTINCT (submittal_id, original_filename, size_bytes)) as duplicate_count
FROM documents WHERE submittal_id IS NOT NULL;

-- Delete duplicates (keeps newest per group)
WITH duplicates AS (
  SELECT id, ROW_NUMBER() OVER (
    PARTITION BY submittal_id, original_filename, size_bytes 
    ORDER BY created_at DESC
  ) as row_num
  FROM documents WHERE submittal_id IS NOT NULL
)
DELETE FROM documents WHERE id IN (SELECT id FROM duplicates WHERE row_num > 1);

-- Verify (should be 0)
SELECT COUNT(*) - COUNT(DISTINCT (submittal_id, original_filename, size_bytes)) as duplicate_count
FROM documents WHERE submittal_id IS NOT NULL;
```

### 2. Storage Cleanup
```typescript
import { cleanupSubmittalStorage } from "@/lib/actions/cleanup"

// For each submittal:
const result = await cleanupSubmittalStorage({
  submittalId: "your-submittal-uuid"
})

console.log(result.message)
// "Successfully deleted X orphaned storage objects"
```

**Or use the UI:** Mount `<StorageCleanup />` component in your settings/admin page.

---

## Verification (After Cleanup)

### Database
```sql
-- Should show duplicate_count = 0
SELECT 
  COUNT(*) as total_documents,
  COUNT(DISTINCT (submittal_id, original_filename, size_bytes)) as unique_documents,
  COUNT(*) - COUNT(DISTINCT (submittal_id, original_filename, size_bytes)) as duplicate_count
FROM documents WHERE submittal_id IS NOT NULL;
```

### Storage
Compare counts:
1. Supabase Dashboard > Storage > submittal-files > `org/*/submittal/*/`
2. Count objects manually
3. Compare with: `SELECT COUNT(*) FROM documents WHERE submittal_id = 'uuid';`
4. Should match exactly after cleanup

---

## Upload Testing

### Test 1: No Duplication
```typescript
// Upload 2 different files
// Expected: 2 rows in DB, 2 objects in storage
SELECT COUNT(*) FROM documents WHERE submittal_id = 'uuid'; -- 2
```

### Test 2: Dedupe Within Session
```typescript
// Upload same file twice without refresh
// Expected: Console log "Skipping duplicate file"
// Expected: Still only 1 row, 1 object
```

### Test 3: Refresh + Retry
```typescript
// Refresh page, upload same file again
// Expected: Allowed (cache cleared, explicit user action)
// Expected: New row created
```

### Test 4: Rate Limit Handling
```typescript
// Upload 10 files at once
// Expected: Max 3 concurrent uploads
// Expected: Yellow banner on 429
// Expected: Auto-resume after 2s
// Expected: All 10 eventually succeed
```

---

## Troubleshooting

### "Multiple GoTrueClient instances detected"
- **Cause:** Singleton violated
- **Check:** Console should show client count = 1
- **Fix:** Already implemented in `lib/supabase/client.ts`

### "429 Too Many Requests"
- **Cause:** Rate limiting
- **Check:** Queue should pause automatically
- **Fix:** Already implemented - wait 2s and retry

### "Orphaned documents"
- **Cause:** Upload failed after registration
- **Check:** Run storage cleanup
- **Fix:** Already auto-deletes on failure

### "Duplicate files uploading"
- **Cause:** Fingerprint dedupe not working
- **Check:** Console logs for "Skipping duplicate"
- **Fix:** Already implemented - verify `seenFingerprintsRef`

---

## Safety Checklist

✅ No RLS changes  
✅ No service role key in browser  
✅ Auth-protected cleanup (org-scoped)  
✅ Batched deletes with delays  
✅ Rate limit detection and pause  
✅ Singleton Supabase client  
✅ Single-attempt auth in server actions  
✅ Orphan cleanup on upload failure  
✅ Max 3 retry attempts  
✅ Fingerprint-based dedupe  

---

## Files to Know

**Scripts:**
- `scripts/026_cleanup_duplicate_documents.sql` - Database dedupe

**Actions:**
- `lib/actions/cleanup.ts` - Storage cleanup server action

**Components:**
- `components/dashboard/storage-cleanup.tsx` - Cleanup UI
- `components/dashboard/upload-queue.tsx` - Hardened uploader

**Docs:**
- `docs/CLEANUP_GUIDE.md` - Full guide with tests
- `docs/CLEANUP_IMPLEMENTATION_SUMMARY.md` - Technical details
- `docs/CLEANUP_QUICK_REFERENCE.md` - This file

---

## Expected Behavior After Cleanup

### Upload Flow
1. User selects files → UploadQueue validates
2. Files added to queue → Fingerprint dedupe checks
3. Queue processes (max 3 concurrent)
4. Each file: Register → Upload → Success
5. On failure: Auto-cleanup orphan metadata
6. On retry: Reuse document ID (no new row)
7. On 429: Pause queue → Show banner → Auto-resume

### Database
- One document row per successfully uploaded file
- No duplicates (same submittal + filename + size)
- Orphans auto-deleted on upload failure

### Storage
- One object per document row
- No orphaned objects (cleaned up manually once)
- Path format: `org/{orgId}/submittal/{submittalId}/{docId}-{filename}`

### Console Logs (Development)
```
[v0] Creating Supabase browser client (count: 1)
[v0] Adding files to queue: 2
[v0] Starting upload for: test.pdf
[v0] Registered document: abc-123
[v0] Upload successful: test.pdf
```

No errors, no rate limits, no duplicates.
