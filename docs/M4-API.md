# M4 internal production API

Cookie session authentication is required for every route under `/api/production`. JSON mutations require same-origin requests and `application/json`. Upload uses a raw `application/octet-stream` body and URI-encoded `X-File-Name`. Errors use `{error}`; stale revision/preview or duplicate order is 409, invalid input is 400, insufficient permission is 403, missing records 404.

| Method/path suffix | Access | Input/result |
| --- | --- | --- |
| GET `options` | authenticated | Purposes, customers, products, BOM summaries, DPE parents and permission flags |
| GET `orders`, `units` | authenticated | `q`, `customerId`, `productModelId`, `purposeId`, `status`, `page`; `{items,total,page}`, 50/page |
| GET `orders/{id}`, `units/{id}` | authenticated | Detail with relations, immutable BOM and chronological events |
| GET `boms/{id}` | authenticated | Read-only `{id,productModelId,version,rows}` snapshot for the order form component table |
| POST `preview` | production.manage | Order draft; returns proposed identifiers, unit/parent summaries and gap warnings without consuming numbers |
| POST `orders` | production.manage | `{order,expectedIdentifiers,confirmIdentifiers:true,acknowledgeGaps}`; 201 `{id,number,units}` |
| PATCH `orders/{id}` | production.manage | `{expectedRevision,priority,dueAt,notes,reason}` |
| PATCH `units/{id}` | production.manage | `{expectedRevision,ipmiIp,internalIp,notes,reason}` |
| POST `orders/{id}/files` | production.manage | Raw upload; 201 immutable file metadata/version |
| GET `files/{id}` | authenticated | Private attachment stream, `nosniff`, no-store |
| POST `orders/{id}/actions` | production.control | PAUSE, RESUME, CANCEL |
| POST `units/{id}/actions` | production.manage for START; production.control otherwise | START, PAUSE, RESUME, CANCEL, ASSIGN, REPARENT, DELIVER, RETURN |
| POST `purposes`, PATCH `purposes/{id}` | catalog.manage | `{code,name,requiresCustomer,active}`; code immutable after creation |
| GET `identifier-settings` | settings.manage | Current year, counter, issued maximum, gap state and config |
| POST `identifier-settings` | settings.manage | `{config:{template,sequenceWidth,familyCodes},reason}`; future identifiers only |
| POST `identifier-counter` | settings.manage | `{expectedLastValue,nextValue,confirmGap:true,reason}`; forward gap only |

Order draft:

The simplified order form submits `customerName` (up to 300 characters), optionally with an existing `customerId`. New names are resolved/reused under the write lock and created only in the final order transaction. Preview never creates a customer. If both fields are present they must identify the same active customer; existing API callers using only `customerId` remain supported.

The preview response also includes `generatedAt`, normalized `order` metadata (number, purpose, priority, dueAt, notes, customer name/code/description/isNew) and `lines` with product metadata, quantity and immutable LOM rows. The UI renders this complete review before final confirmation. `generatedAt` is the preparation time, not the final persisted order creation timestamp. Locally selected form file names/sizes are displayed by the client and files are uploaded after order creation, as before. Existing response fields `year`, `hasGap`, `warnings` and `units` remain available.

For built-in purposes, CUSTOMER_ORDER, TEMPORARY_ORDER and CUSTOMER_TEST require a customer at order creation. PREPRODUCTION and EXHIBITION reject customer fields at creation; later unit assignment remains available. Custom purposes retain their configured requiresCustomer setting. Product family is a client-side filter; the server validates the actual selected product and immutable BOM, rather than trusting a family string from the client.

```json
{
  "number": "ORD-001",
  "customerId": "<customer-uuid-or-null>",
  "customerName": "امور مالیاتی بیرجند",
  "purposeId": "<purpose-uuid>",
  "priority": "NORMAL",
  "dueAt": "1405/09/20",
  "notes": "",
  "lines": [
    {"productModelId":"<dpe-uuid>","bomVersionId":"<bom-uuid>","quantity":1},
    {"productModelId":"<dae-uuid>","bomVersionId":"<bom-uuid>","quantity":2,"parentLineIndex":0,"parentUnitIndex":0}
  ]
}
```

Indices are zero-based. An existing parent uses `parentUnitId`; do not combine with `parentLineIndex`. Each DAE in a line attaches to the selected DPE. Unparented DAE is restricted to PREPRODUCTION with no customer. BOM must belong to the model and match any customer/order scope.

Every action includes `{expectedRevision,action,reason}`. CANCEL also requires `confirmCancellation:true`. ASSIGN adds `{customerId,purposeId}`; REPARENT adds `{parentId}` (nullable only for eligible preproduction). START requires an uploaded order form. DELIVER requires WAREHOUSE, customer and eligible linked DPE/DAEs. RETURN of DPE also returns delivered DAEs. There is no manual WAREHOUSE action in M4.

Product snapshot, original order/line, BOM reference and unit identifier cannot be edited. Customer/parent changes preserve identity and record reason, actor and time. Counter adjustments, role grants, metadata and production events are audited. Upload byte limit defaults to 100 MiB and is configurable via `ATLAS_MAX_UPLOAD_BYTES`.
