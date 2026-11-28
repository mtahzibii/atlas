# M8 documents and search API

All endpoints require the existing session cookie. Mutations enforce same-origin and effective permissions under the production write lock. Existing M6 upload/download URLs remain valid.

| Method | Route | Behavior |
| --- | --- | --- |
| GET | `/api/documents?q=&page=1` | 25 logical documents per page, immutable versions and effective library permission; normalized/fuzzy title/name/description search |
| GET | `/api/documents/{documentId}` | All versions, authors and connection history |
| GET | `/api/documents/options?q=identifier` | `documents.manage`; active models, selectable stage keys and up to 25 matching unit IDs/revisions |
| POST | `/api/documents` | `documents.manage`; stream a new logical document and its first version |
| POST | `/api/documents/{documentId}/versions` | Append an immutable version; library manager or current performer of the originating attempt; never silently applies to existing targets |
| GET / HEAD | `/api/documents/versions/{versionId}/download` | Authenticated binary attachment, content metadata, single byte ranges, private no-store |
| GET / HEAD | `/api/documents/versions/{versionId}/preview` | Inline verified PDF/PNG/JPEG or first TIFF page converted to PNG; 415 for other types; Range/HEAD support |
| GET | `/api/documents/steps/{stepId}` | All attempt link records, versions, removals, current unit/stage revisions and edit capability |
| GET | `/api/documents/units/{unitId}` | Direct unit references and all step/run documents, including historical versions |
| GET | `/api/documents/models/{productModelId}` | Model references, including removed associations |
| POST | `/api/documents/links` | Connect one explicit file version to models, a unit or a stage; replacing a same-document reference archives prior links |
| POST | `/api/documents/links/{linkId}/remove` | Record removal with reason; retains binary/version/link history |
| GET | `/api/search?q=` | Normalized/fuzzy search across units, serials, orders, customers, products, parts, users and documents; safe display fields and destinations only |
| GET | `/api/search/options` | Public-to-authenticated users' names/IDs and allowed filter choices; no credentials/session fields |
| GET | `/api/search/units` | Advanced filters, stable sorting and 50-row pages |
| GET | `/api/search/units/export` | Exactly the filtered/sorted result as RTL XLSX, capped explicitly at 10000 rows |

Binary uploads use `application/octet-stream` and URI-encoded `X-File-Name`, `X-File-Title`, `X-File-Description`, `X-Change-Reason`. `X-Document-Version` is the expected latest version (0 for new documents). A performer publishing a version also supplies `X-Step-Revision` and `X-Unit-Revision`; permission/ownership are rechecked after streaming. A failed metadata transaction removes the temporary/moved file. `ATLAS_MAX_UPLOAD_BYTES` bounds both Content-Length and actual streamed bytes. Errors include 400 (invalid name/type/metadata), 403 (permission/ownership/state), 409 (stale version/context), 413 (operational limit), 415 (unsupported preview), 416 (bad range), 422 (TIFF decode failure).

The UI sends long descriptions/reasons in the body to avoid HTTP header limits: `X-File-Metadata-Bytes: N` identifies a UTF-8 JSON prefix of at most 65536 bytes, immediately followed by the exact binary file bytes. Recognized metadata fields are `name`, `title`, `description`, `reason`, `documentVersion`, `stepRevision`, `unitRevision`; the corresponding header constraints still apply. The server reads only the bounded metadata prefix before file streaming, removes its length from Content-Length, and hashes/stores file bytes only. Browser `Blob([prefix, file])` avoids buffering the full file in JavaScript. Clients without this framing header keep the previous raw-body protocol. The existing M6 stage upload endpoint accepts both forms as well.

Link body: `versionId`, `target` (`MODEL`, `UNIT`, `STEP`), `targetIds` (1–100 distinct UUIDs for MODEL, exactly one otherwise), `reason`. MODEL requires `stepKey`. UNIT requires `expectedUnitRevision`. STEP requires both `expectedStepRevision` and `expectedUnitRevision`. Removal uses `reason` and the same relevant revisions. Before-start guide operations increment the unit/order revision without starting or updating the initial workflow step; in-progress document mutations increment step/unit/order revisions. Guides never satisfy execution-evidence or ATP-output gates. Versions remain readable after links are removed.

Advanced unit filter keys: `q`, `customerId`, `productModelId`, `partModelId` (currently installed components), `purposeId`, `createdById`, `performedById`, `approvedById`, `family`, `stepKey`, `status`, `from`, `to`, `hasDocument` (`yes`/`no`), `sort` (`identifier`, `createdAt`, `productionStartedAt`, `status`), `direction` (`asc`/`desc`), `page`. Empty values are omitted. `from`/`to` represent calendar dates encoded as ISO UTC midnight; comparisons use the unit production timestamp's Tehran day, inclusive of the ending date. Count/results are read in RepeatableRead. Sorting uses ID as a deterministic tie-breaker. No-match queries are not replaced by an unfiltered fallback.
