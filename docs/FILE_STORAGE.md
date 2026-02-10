# File Storage - Submit Manager

## Quick Reference

**Bucket**: `submittal-files` (private, 50MB limit)  
**Table**: `documents` (metadata with RLS org-scoping)  
**Server Actions**: `lib/actions/documents.ts`

## Storage Path Convention

```
org/{org_id}/submittal/{submittal_id}/{doc_id}/{filename}
org/{org_id}/misc/{doc_id}/{filename}
```

## Documents Table Columns

| Column | Type | Purpose |
|--------|------|---------|
| id | uuid | Primary key, used in path |
| organization_id | uuid | Multi-tenant isolation (RLS) |
| project_id | uuid | Optional project reference |
| submittal_id | uuid | Optional submittal reference |
| bucket | text | Storage bucket (always `submittal-files`) |
| path | text | Full path in bucket |
| original_filename | text | User-provided filename |
| mime_type | text | File type (allowlist: PDF, DOCX, XLSX, CSV, TXT) |
| size_bytes | bigint | File size (max 50MB enforced) |
| created_by | uuid | User who uploaded |
| created_at | timestamptz | Creation time |
| updated_at | timestamptz | Last update time |

**Indexes**: bucket+path (unique), organization_id, submittal_id, project_id, created_by

## Server Actions API

### registerDocument(input)
Register a new document and get storage path.

**Input**: `{ original_filename, mime_type, size_bytes, project_id?, submittal_id? }`  
**Returns**: `{ documentId, bucket, path, organizationId }`  
**Validates**: MIME type allowlist, 50MB size limit  
**Creates**: Metadata record in documents table

### getSignedDownloadUrl(input)
Generate short-lived signed URL for download.

**Input**: `{ document_id, expires_in? }` (expires_in: 0-3600 sec, default 300)  
**Returns**: `{ url, expiresAt, original_filename, mime_type, size_bytes }`  
**Enforces**: RLS via document lookup (org-scoped)

### listSubmittalDocuments(submittalId)
List all documents for a submittal.

**Input**: `submittalId: string (uuid)`  
**Returns**: `Document[]` (ordered by created_at DESC)  
**Enforces**: RLS automatically filters by org

### deleteDocument(documentId)
Delete document from storage and metadata table.

**Input**: `documentId: string (uuid)`  
**Returns**: `{ success: true }`  
**Side Effects**: Removes file from storage bucket + metadata record

## Security Model

- **RLS**: Documents table uses `is_org_member()` for SELECT/INSERT/UPDATE/DELETE
- **Storage Policies**: Path-based enforcement restricts `org/{user_org_id}/...` access
- **Signed URLs**: Server-generated, short-lived (default 5 min), expire automatically
- **No Public Access**: Bucket is private, direct URLs impossible
- **Input Validation**: MIME type allowlist, 50MB size limit enforced server-side

## Allowed MIME Types

- `application/pdf` (PDF)
- `application/vnd.openxmlformats-officedocument.wordprocessingml.document` (DOCX)
- `application/msword` (DOC)
- `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` (XLSX)
- `application/vnd.ms-excel` (XLS)
- `text/csv` (CSV)
- `text/plain` (TXT)

## Migrations & Execution

**Files Created**:
- `scripts/023_create_documents_table.sql` - Creates table, indexes, policies, trigger
- `scripts/024_create_storage_bucket.sql` - Creates bucket, configures MIME types, policies

**Execute in Supabase SQL Editor**:
```sql
-- 1. Copy & paste scripts/023_create_documents_table.sql → Run
-- 2. Copy & paste scripts/024_create_storage_bucket.sql → Run
```

Or via CLI:
```bash
supabase db execute --file scripts/023_create_documents_table.sql
supabase db execute --file scripts/024_create_storage_bucket.sql
```

## Verification Queries

```sql
-- Documents table exists
SELECT table_name FROM information_schema.tables WHERE table_name = 'documents';

-- RLS enabled
SELECT tablename, rowsecurity FROM pg_tables WHERE tablename = 'documents';

-- RLS policies exist
SELECT policyname FROM pg_policies WHERE tablename = 'documents';

-- Bucket exists
SELECT id, name, public FROM storage.buckets WHERE id = 'submittal-files';

-- Storage policies exist
SELECT policyname FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects';
```

## Implementation Status

✓ Backend migrations (023, 024) created and documented  
✓ Server actions (lib/actions/documents.ts) complete with Zod validation  
✓ RLS policies enforcing org-scoped access  
✓ Signed URLs for short-lived private file access  

⏳ UI Components - Pending implementation:
- File upload component
- Document list view
- Download buttons
- Delete confirmation dialogs

## Testing

```typescript
// Register a document
const reg = await registerDocument({
  original_filename: 'test.pdf',
  mime_type: 'application/pdf',
  size_bytes: 1000,
  submittal_id: null,
});
console.log(reg.data.path); // Use this path for upload

// Generate signed URL
const url = await getSignedDownloadUrl({
  document_id: reg.data.documentId,
  expires_in: 300,
});
console.log(url.data.url); // Short-lived download URL

// List submittal documents
const docs = await listSubmittalDocuments('submittal-id-here');
console.log(docs.data); // Array of document metadata

// Delete document
await deleteDocument('document-id-here');
```

## Related Documentation

- Server actions implementation: `lib/actions/documents.ts`
- Table migrations: `scripts/023_create_documents_table.sql`, `scripts/024_create_storage_bucket.sql`
- Backend changelog: `docs/CHANGELOG_BACKEND.md` (Feb 1, 2025 entry)
