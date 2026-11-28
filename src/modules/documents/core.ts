import type { Prisma, WorkflowFile, WorkflowStep } from "@/generated/prisma/client";
import { digest, json } from "@/modules/checklists/core";
import { AppError } from "@/lib/http";
type Tx = Prisma.TransactionClient;
// Existing M6 endpoints and downloads remain valid; bytes are not copied.
export async function registerWorkflowFile(tx: Tx, file: WorkflowFile) {
  await tx.document.create({ data: { id: file.id, title: file.title, originStepId: file.stepId, originAttempt: file.attempt, createdById: file.createdById, createdAt: file.createdAt } });
  await tx.documentVersion.create({ data: { id: file.id, documentId: file.id, version: 1, title: file.title, description: file.description, name: file.name, size: file.size, mimeType: file.mimeType, sha256: file.sha256, storageArea: "WORKFLOW", legacyFileId: file.id, reason: "بارگذاری سند تلاش جاری", createdById: file.createdById, createdAt: file.createdAt } });
  await tx.documentLink.create({ data: { versionId: file.id, target: "STEP", purpose: "EVIDENCE", stepId: file.stepId, attempt: file.attempt, reason: "ثبت سند مرحله", createdById: file.createdById } });
}
export async function bindModelDocuments(tx: Tx, productModelId: string, steps: { id: string; key: string }[], actorId: string | null) {
  const links = await tx.documentLink.findMany({ where: { target: "MODEL", productModelId, removal: null } });
  for (const link of links) { const step = steps.find(s => s.key === link.stepKey); if (step) await tx.documentLink.create({ data: { versionId: link.versionId, target: "STEP", purpose: "GUIDE", stepId: step.id, attempt: 0, sourceLinkId: link.id, reason: "ثبت نسخه راهنمای مدل هنگام ایجاد گردش", createdById: actorId ?? link.createdById } }); }
}
export async function beginDocuments(tx: Tx, after: WorkflowStep, actorId: string) {
  const guides = await tx.documentLink.findMany({ where: { stepId: after.id, attempt: after.attempt - 1, purpose: "GUIDE", removal: null } });
  for (const guide of guides) await tx.documentLink.create({ data: { versionId: guide.versionId, target: "STEP", purpose: "GUIDE", stepId: after.id, attempt: after.attempt, sourceLinkId: guide.id, reason: "راهنمای محفوظ برای تلاش تازه", createdById: actorId } });
}
export async function evidenceCount(tx: Tx, step: Pick<WorkflowStep, "id" | "attempt">) { return tx.documentLink.count({ where: { stepId: step.id, attempt: step.attempt, purpose: "EVIDENCE", removal: null } }); }
async function evidence(tx: Tx, step: WorkflowStep) { return tx.documentLink.findMany({ where: { stepId: step.id, attempt: step.attempt, removal: null }, select: { id: true, versionId: true, purpose: true, version: { select: { sha256: true } } }, orderBy: { id: "asc" } }); }
export async function sealDocuments(tx: Tx, step: WorkflowStep, actorId: string) { const links = await evidence(tx, step); await tx.documentSubmission.create({ data: { stepId: step.id, attempt: step.attempt, links: json(links), sha256: digest(links), createdById: actorId } }); }
export async function assertDocumentEvidence(tx: Tx, step: WorkflowStep) {
  const snapshot = await tx.documentSubmission.findUnique({ where: { stepId_attempt: { stepId: step.id, attempt: step.attempt } } });
  // Pre-M8 submissions retain their original M6 evidence rules; no signatures are fabricated.
  if (snapshot && digest(await evidence(tx, step)) !== snapshot.sha256) throw new AppError("نسخه مستندات پس از ارسال تغییر کرده است؛ بازبینی مرحله لازم است.", 409);
}
