# M5 internal API

All routes require a valid session; JSON mutations enforce same-origin checks and recheck permissions inside the shared advisory write lock. Base path: `/api/assembly`. Dates are ISO strings; slots are zero-based. `expectedRevision` is the current production unit revision, returned by the unit-parts GET. Stale writes return 409. Validation/health/state failures return 400; forbidden operations return 403; missing records return 404.

| Method | Route | Permission / result |
| --- | --- | --- |
| GET | `/units/{id}` | Authenticated: current plan/version, active and removed components, changes, models, missing required counts, permissions |
| POST | `/units/{id}/check` | Authenticated: live serial/model/test/active-location checks; no write |
| POST | `/units/{id}/install` | `parts.manage`; atomic batch install, 201 |
| POST | `/units/{id}/plan` | `parts.manage`; request LOM deviation, 201; `approve:true` additionally requires `parts.approve` |
| POST | `/changes/{id}` | `parts.approve`; approve/reject pending plan; immutable decision |
| POST | `/components/{id}` | `parts.manage` for CORRECT; `parts.replace` for REPLACE/REMOVE |
| GET | `/history?serial=...` | Authenticated: physical/test identity, files, installation chain and events; test-only fallback before first installation |
| POST | `/disposition/{id}` | `parts.disposition`; only for inactive physical identity |

`check` body: `{entries:[{rowKey,partModelId,serial,ignoreComponentId?}]}` (max 500). Returns `{matches:[{index,serial,level,message,identityId,testedPartId,location}]}`; levels ERROR/WARNING/OK/NEUTRAL, location null or `{id,identifier}`. It is advisory; saving revalidates atomically. `ignoreComponentId` only affects this read-only check, for editing an installed component.

`install` body: `{expectedRevision,entries:[{rowKey,slot,partModelId,serial}],reason?}`; max 500 entries. Default keys are `bom-0`, `bom-1`, etc.; approved additions use `extra-{uuid}`. Server snapshots the chosen model and effective category policy. Empty serial allowed only for OPTIONAL/NONE. Duplicate normalized serials or slots reject the entire request. Returns `{installed,warnings}`.

`plan` body: `{expectedRevision,rows:[{key,categoryId,partModelId,quantity,variable,optional,alternativeIds,notes}],reason,approve?}`. Min one/max 300 rows, max 10,000 slots each. Fixed rows require a model; models/alternatives must be active in the category. Existing active installations must fit an approved plan. Source BOM remains unchanged. Pending requests do not change the effective plan.

`changes/{id}` body: `{expectedRevision,decision:"APPROVE"|"REJECT",note}`. Approval requires the request's base plan version still be current and active installed parts remain compatible; stale requests can be rejected. Requester data cannot be overwritten during decision.

`components/{id}` body: `{expectedRevision,action:"CORRECT"|"REPLACE"|"REMOVE",partModelId?,serial?,reasonCode,reason,disposition?}`. reasonCode: FAILURE/UPGRADE/CUSTOMER_REQUEST/SCAN_CORRECTION/OTHER. disposition: REMOVED(default), FREE, DEFECTIVE, QUARANTINE. Removal and replacement insertion share one transaction; errors leave the original installation intact. Correction is prohibited after the permanent warehouse lock, including returned devices. Removal/replacement works after delivery, except paused/cancelled units. A known FAIL test cannot become FREE.

`disposition/{id}` body: `{status:"FREE"|"REMOVED"|"DEFECTIVE"|"QUARANTINE",reason}`; id is the physical PartIdentity, not TestedPart id. TestedPart status is synchronized, with events in both histories. Test-only records continue to use the M3 status API until their first installation.

New M3 behavior: registering a first test for an already known physical serial links its identity and preserves all installation history. Model conflicts reject; FAIL while installed rejects until removal. Ever-installed serials remain immutable. Existing M3 private log download paths remain unchanged.
