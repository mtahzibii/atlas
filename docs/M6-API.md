# M6 workflow API

Base: `/api/workflow`; all endpoints require a session. JSON mutations enforce same-origin and a 1 MiB body limit. Uploads use raw binary and the shared operational file-size limit. Mutations acquire the common advisory lock and recheck current active user, coarse permission, configured role, performer and optimistic revisions. No external notification is sent.

| Method | Route | Result / permission |
| --- | --- | --- |
| GET | `/units/{unitId}` | Unit, current run first, all historical runs, step snapshots, actors, files/events, applicable templates and actor permissions |
| GET | `/dashboard` | Current-role executable tasks / independent reviews and actual production counts; first 100 tasks plus total |
| GET | `/templates` | `workflow.configure`; all template versions, roles, products and defaults |
| POST | `/templates` | `workflow.configure`; publish immutable version, 201 |
| POST | `/units/{unitId}/template` | `workflow.control`; archive by creating a new current cycle, 201 |
| POST | `/steps/{stepId}` | Execute, review or managerial action; 200 |
| POST | `/steps/{stepId}/files` | `workflow.execute` and current performer; immutable attempt attachment, 201 |
| GET | `/files/{fileId}` | Authenticated private attachment download |

Step mutation: `{expectedRevision,expectedUnitRevision,action,reason,notes?,atpExecutor?,atpConfirmed?}`. `expectedRevision` belongs to the step; `expectedUnitRevision` belongs to the unit. Both are returned by the workflow GET. Actions START/SAVE/SUBMIT/FAIL require `workflow.execute` and the snapshotted executor role; only the current performer can edit or submit. START claims a fresh attempt from NOT_STARTED/FAILED and resets the new attempt's fields. APPROVE/REJECT require `workflow.approve`, an allowed reviewer role, a PENDING_APPROVAL step and a different user. SKIP/RESET require `workflow.control`: SKIP may waive a noncore step with reason; RESET returns an unfinished IN_PROGRESS/PENDING_APPROVAL attempt to FAILED so an eligible actor can start the next attempt. Neither operation changes approved history.

State machine: NOT_STARTED → IN_PROGRESS → PENDING_APPROVAL → APPROVED; execution FAIL or review REJECT/manager RESET → FAILED → new IN_PROGRESS attempt. SKIP is an explicit managerial terminal decision, forbidden for ORDER/PARTS/FINAL. Terminal steps and archived cycles cannot be edited.

SUBMIT checks prerequisites and evidence requirements; APPROVE rechecks them and rejects changed evidence. ORDER requires an actual production-order file. PARTS requires the active approved LOM quantities and no pending LOM change. ATP always requires an attempt file, executor name and file-review confirmation. FINAL requires all required previous stages to be approved/waived, no open in-progress/pending/failed stage, complete parts, and unchanged submitted evidence. Final approval and transition to WAREHOUSE are atomic. Parts lock is never cleared on return.

Template publication: `{scopeKey,expectedLatestVersion,reason,steps:[{key,title,executorRoles,approverRoles,dependencies,required,fileRequired,notesRequired}]}`. Scope DEFAULT, FAMILY:<known family>, or MODEL:<active UUID>. Max 30 steps; role codes must exist. ORDER/PARTS are first, FINAL last; core stages remain required. Dependencies point to prior positions, and FINAL depends on all mandatory stages. A new template affects newly created units only. General execute/approve permissions remain necessary even if a role is listed in a stage.

Explicit application: `{expectedUnitRevision,templateId?,reason}`. Omitted template selects latest model/family/default. A supplied template must be applicable to this unit's model/family/default. Current run is selected by highest cycle; prior runs remain readable with all documents/events. Application is prohibited on PAUSED/CANCELLED/WAREHOUSE/DELIVERED devices. A returned device may start a new cycle with managerial reason.

Upload headers: `Content-Type: application/octet-stream`, URI-encoded `X-File-Name` and `X-File-Title`, integer `X-Step-Revision` and `X-Unit-Revision`. Stream is bounded, hash calculated, filename normalized and known format checked. After disk write, permissions/state/revisions are revalidated under the transaction lock; failure removes that upload's files. Successful upload increments step and unit revisions, so multi-file clients must refresh revisions between uploads. Previous-attempt files cannot satisfy the new attempt's file requirement.

Errors: 401 no session; 403 permissions/role/performer; 400 state, dependency, evidence requirement, self-review or incompatible template; 409 stale revisions, stale submitted evidence, outdated template version or archived cycle; 413 oversized body/file. All API responses are no-store. Files are attachment-only with nosniff and sandbox headers. Dates are ISO UTC; UI displays Tehran/Persian dates.
