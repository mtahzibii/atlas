# M7 checklist API

Cookie authentication is required for every endpoint. Mutations enforce same origin, a 2 MiB JSON limit and the existing production write lock. Error responses use the common `{error}` shape.

| Method | Route | Behavior |
| --- | --- | --- |
| GET | `/api/checklists/steps/{id}` | Frozen binding/template, all attempts, answers, contexts, document versions, events and current edit permission |
| POST | `/api/checklists/instances/{id}` | Current performer saves answers or explicitly refreshes context; `workflow.execute` and configured stage role required |
| GET | `/api/checklists/options` | Admin editor options, all template/reference versions, active products/parts/categories; `checklists.configure` required |
| POST | `/api/checklists/templates` | Append version for code/scope; `checklists.configure` required |
| POST | `/api/checklists/references` | Append version for one part model; `checklists.configure` required |
| GET | `/api/checklists/documents?q=identifier` | Most recent 100 records and total; authenticated read |
| GET | `/api/checklists/documents/{id}/print` | Standalone A4 RTL HTML, local embedded font/logo, restrictive CSP, immutable document hash verification |
| GET | `/api/checklists/documents/{id}/pdf` | Attachment generated locally; 503 when renderer unavailable or busy |

Instance mutation: `expectedRevision`, `expectedStepRevision`, `expectedUnitRevision`, `action` (`SAVE` default / `REFRESH`), `reason` and `answers`. Each answer contains `itemId`, `state` (`PENDING`, `DONE`, `NA`), `value` and `note`. Server stamps actual actor/time; client actor stamps are ignored. REFRESH resets answers and captures current header, component facts and latest applicable references, with before/after history. Every mutation increments instance/stage/unit/order revisions. Stale revisions/context return 409; another performer or old attempt is forbidden. Submitted and approved answers cannot be edited.

Template publication: `code`, `scopeKey` (`DEFAULT`, `FAMILY:…`, `MODEL:uuid`), `expectedLatestVersion`, `title`, `isSample`, `reason`, `sections`. A section has unique `id`, `title`, `items`; an item has unique `id`, `text`, `kind` (`CHECK`, `VALUE`, `NOTE`), `required`, `allowNa`, `help`, `valueLabel`, `valueType` (`TEXT`, `IP`, `NUMBER`), `condition`, optional `referenceKey` and `referencePartModelId`. Conditions support `families`, `productModelIds`, `chassisBrands`, `controllerModels` and `partModelIds`. Different condition fields combine with AND; choices within each field combine with OR. At least one required actionable item and at most 400 items are allowed.

Reference publication: `partModelId`, `expectedLatestVersion`, `reason`, `values` with unique uppercase `key`, display `label`, `value`. Headers/references are frozen per attempt; later publication does not alter prior answers/documents.

Workflow step definitions accept optional `checklistCode`: absent uses the default mapping for the five production forms, `null` explicitly disables it, a code selects a scoped template. ATP is not automatically mapped to the sample. M6 SUBMIT/APPROVE check checklist completeness; completed electronic forms satisfy the form evidence requirement except ATP, whose actual output is always required. SUBMIT creates document version 1; APPROVE by another user creates version 2 without modifying version 1. New workflow cycles bind current applicable versions; retry retains its original template binding.
