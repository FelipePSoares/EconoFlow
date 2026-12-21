# Attachments

> **Summary:** Upload and link lifecycle, parent-specific file policies, the object-storage-only backend, content sniffing and the completed MinIO cutover record.
>
> **Read this when:** you touch uploads, downloads, attachment validation, temporary-file cleanup or storage configuration.
>
> **Related:** [Expense requirements](../../requirements/shared/expenses.md#attachments), [Background services](./background-services.md), [Configuration](./configuration.md), [Data model](../shared/data-model.md).

## Attachment lifecycle

```
┌──────────┐  Upload temp file   ┌───────────────────────────────┐
│  Client  │ ─────────────────► │ POST /temporary-attachments     │
└──────────┘                     └─────────────┬─────────────────┘
                                               │ IAttachmentStorageService.SaveAsync()
                                               │ Attachment { IsTemporary=true }
                                               ▼
                                  S3-compatible object storage (MinIO)
                                               │
                  POST /{expenseId}/attachments or /{incomeId}/attachments (link)
                               │
                               ▼
                   Attachment { IsTemporary=false, ExpenseId=… | IncomeId=… }

Cleanup job (7-day TTL) deletes orphaned IsTemporary attachments.
```

An `Attachment` has exactly one parent: an `Expense`, an `ExpenseItem`, or an `Income` (enforced by `Attachment.Validate`). The parent kinds differ in policy:

| Parent | Route prefix | Attachment types | Cardinality |
|--------|--------------|------------------|-------------|
| `Expense` | `api/Projects/{projectId}/Categories/{categoryId}/Expenses` | `General`, `DeductibleProof` | Unlimited `General`; at most one `DeductibleProof` (enforced by the filtered unique index on `(ExpenseId, AttachmentType)`) |
| `ExpenseItem` | `.../Expenses/{expenseId}/ExpenseItems` | `General`, `DeductibleProof` | Unlimited |
| `Income` | `api/Projects/{projectId}/Incomes` | `General` only (no deductible-proof concept) | Unlimited — uploading never replaces an earlier file |

Each parent exposes the same four routes: `POST .../temporary-attachments`, `POST .../{id}/attachments`, `GET .../{id}/attachments/{attachmentId}`, `DELETE .../{id}/attachments/{attachmentId}`. Web clients link files at save time through `temporaryAttachmentIds` on the create/`PATCH` payload; the mobile client uploads straight onto an existing record.

`IAttachmentStorageService` abstracts the storage operation (save, open, delete). `MinioAttachmentStorageService` is its **only** implementation: it writes to any S3-compatible object storage (MinIO) via a decoupled `IMinioS3Client` adapter — swapping to Amazon S3 later requires only a new `IMinioS3Client` implementation.

There is no file-system backend. A disk-backed provider existed during the cutover to object storage and was removed with the migration job below; a container's own filesystem is not durable and not backed up, so a configuration mistake must not be able to route uploads there. `AttachmentStorageServiceFactory.Create` therefore throws at start-up when `S3_ENDPOINT` or `S3_BUCKET` is missing rather than falling back to anything, and `AttachmentStorageSingleBackendTests` fails if a second implementation reappears. The local development stack runs its own MinIO service (`docker-compose.dev.yml`) so development and production share one backend.

Object keys are `yyyy/MM/dd/{guid}{ext}` in the bucket, so existing `StorageKey` values in the database map 1:1 to object names with no schema change.

## Content verification

The `Content-Type` a client sends is a claim, so `AttachmentUploadPolicy` verifies the bytes as well as the declared type (`SniffContentType`):

| Signature | Detected type |
|-----------|---------------|
| `%PDF-` | `application/pdf` |
| `\x89PNG\r\n\x1a\n` | `image/png` |
| `FF D8 FF` | `image/jpeg` |
| `RIFF` … `WEBP` | `image/webp` |
| ISO-BMFF `ftyp` with a HEVC brand (`heic`, `heix`, `heim`, `heis`, `hevc`, `hevx`) | `image/heic` |
| ISO-BMFF `ftyp` with `heif`, or a mode brand (`mif1`/`msf1`) before a HEVC brand | `image/heif` |

The declared type must be on the allow-list *and* the bytes must independently detect as an allowed type:

- **Detected, but different from declared** — rejected with `AttachmentContentTypeMismatch` (keyed to `contentType`). The client labelled the file wrongly; nothing is stored.
- **Nothing detected** — an executable, a script, an SVG, or a file truncated before its signature completes — rejected with `AttachmentContentNotRecognized` (keyed to `contentType`).
- **Detected and matching** — stored. The type written to `Attachment.ContentType` is the **detected** one, never the declaration, and `image/jpg` is folded into `image/jpeg` (`NormalizeContentTypeForStorage`).

Validation is ordered cheapest-first: the length and declared-type checks run before any bytes are read, so a request that will be refused never gets its body buffered. A seekable stream is left at its original position; a forward-only request body is copied into a `MemoryStream` once, before validation, because the signature read consumes its head and the storage adapter needs a rewindable stream. **The bytes are inspected once**: validation returns the detected type through an `out` parameter and that single verdict is what gets stored, so no path re-reads the stream. Note that `IAttachmentStorageService.SaveAsync` has no content-type parameter, so the *object's* type in the bucket still comes from the file-name extension (`MimeTypeFromExtension`); `Attachment.ContentType` in the database is the authoritative, content-verified one. Download actions serve the stored type with `Content-Disposition: attachment` (from the download name) and `X-Content-Type-Options: nosniff`, so a mislabelled file cannot be rendered inline as HTML or SVG.

## Historical cutover (local disk → MinIO)

The runbook below was followed when the deployment moved from local disk to MinIO, and both the one-shot migration job (`AttachmentMigrationBackgroundService` + `AttachmentMigrationService`) and the file-system provider it read from have since been deleted. It is kept only for the record; nothing here can be run any more.

1. **Deploy with the current provider** — keep `AttachmentStorage:Provider=FileSystem` and ensure `EconoFlow_ATTACHMENTS_ROOT_PATH` still points at the existing local attachments folder.
2. **Configure MinIO** via environment variables (`S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`). These must be set in the host environment only — never committed to the repository.
3. **Dry-run the migration** — set `AttachmentStorage:Migration:Enabled=true` and `DryRun=true`, deploy, and read the logged summary (`Total`/`Migrated`/`AlreadyPresent`/`Failed`) to confirm the counts look right without copying anything.
4. **Run the real migration** — set `DryRun=false`, redeploy/restart. The job is idempotent (skips objects already in the bucket) and resumable across restarts.
5. **Verify** the logged `Migrated` + `AlreadyPresent` equals the total attachment row count in the database.
6. **Switch the provider** — set `AttachmentStorage:Provider=Minio` and restart. Uploads now go straight to MinIO; downloads (still proxied through the backend) read from MinIO.
7. **Smoke test** — upload a temporary attachment, attach it to an expense, download it, and delete it.
8. **Archive the local folder** — after a soak period, back up and remove the old local attachments directory.

---
