-- Migration 026: Clean up duplicate document metadata
-- This script identifies and removes duplicate document rows
-- keeping only the newest row per (submittal_id, original_filename, size_bytes) group

-- STEP 1: Count duplicates before cleanup
-- Run this first to see how many duplicates exist
SELECT 
  'BEFORE CLEANUP' as phase,
  COUNT(*) as total_rows,
  COUNT(*) - COUNT(DISTINCT (submittal_id, original_filename, size_bytes)) as duplicate_count
FROM documents
WHERE submittal_id IS NOT NULL;

-- STEP 2: Preview duplicates (show which files will be cleaned)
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
ORDER BY duplicate_count DESC, submittal_id, original_filename
LIMIT 50;

-- STEP 3: Delete duplicates, keeping only the newest per group
-- Uses a CTE to identify rows to delete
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

-- STEP 4: Verify cleanup (count after)
SELECT 
  'AFTER CLEANUP' as phase,
  COUNT(*) as total_rows,
  COUNT(*) - COUNT(DISTINCT (submittal_id, original_filename, size_bytes)) as duplicate_count
FROM documents
WHERE submittal_id IS NOT NULL;

-- STEP 5: Confirm no duplicates remain
SELECT 
  submittal_id,
  original_filename,
  size_bytes,
  COUNT(*) as duplicate_count
FROM documents
WHERE submittal_id IS NOT NULL
GROUP BY submittal_id, original_filename, size_bytes
HAVING COUNT(*) > 1;
-- Should return 0 rows
