import { z } from "zod";
import { serialSchema } from "../tested-parts/policy";
import { partNumberSchema, type BomSnapshotRow } from "@/modules/catalog/schemas";

export type PlanRow = BomSnapshotRow & { key: string; node?:import("./nodes").PartNode; manualPartNumber?: string };
export const revision = z.number().int().min(0);
const rowKey = z.string().regex(/^(bom-\d+|extra-[0-9a-f-]{36})$/);
export const dispositions = ["REMOVED", "FREE", "DEFECTIVE", "QUARANTINE"] as const;
export const dispositionNames: Record<string, string> = { REMOVED: "خارج‌شده؛ نیازمند بررسی", FREE: "سالم و آزاد", DEFECTIVE: "معیوب", QUARANTINE: "قرنطینه" };
export const replacementReasons = ["FAILURE", "UPGRADE", "CUSTOMER_REQUEST", "SCAN_CORRECTION", "OTHER"] as const;
export const reasonNames: Record<string, string> = { FAILURE: "خرابی", UPGRADE: "ارتقا", CUSTOMER_REQUEST: "درخواست مشتری", SCAN_CORRECTION: "اصلاح اسکن", OTHER: "سایر" };
export const entrySchema = z.object({ node:z.enum(["A","B","shared","unknown"]).optional(), rowKey, slot: z.number().int().min(0).max(9999), partModelId: z.string().uuid(), serial: z.union([z.literal(""), serialSchema]).default("") });
export const installSchema = z.object({ managerApproval:z.boolean().optional(), draftId:z.string().uuid().optional(), expectedRevision: revision, entries: z.array(entrySchema).max(500), completeStage: z.boolean().default(false), reason: z.string().trim().min(3).max(3000).default("ثبت اولیه قطعات دستگاه") }).superRefine((value, context) => {
  if (!value.entries.length && !value.completeStage && !value.draftId) context.addIssue({code:"custom",path:["entries"],message:"حداقل یک قطعه انتخاب کنید."});
  const slots = new Set<string>(), serials = new Set<string>();
  value.entries.forEach((e, i) => { const key = `${e.rowKey}:${e.slot}`; if (slots.has(key) || e.serial && serials.has(e.serial)) context.addIssue({ code: "custom", path: ["entries", i], message: "سریال یا جایگاه در همین ثبت تکراری است." }); slots.add(key); if (e.serial) serials.add(e.serial); });
});
export const changeSchema = z.object({ managerApproval:z.boolean().default(false), expectedRevision: revision, action: z.enum(["CORRECT", "REPLACE", "REMOVE"]), partModelId: z.string().uuid().optional(), serial: z.union([z.literal(""), serialSchema]).default(""), reasonCode: z.enum(replacementReasons), reason: z.string().trim().min(3).max(3000), disposition: z.enum(dispositions).default("REMOVED") });
export const planRowSchema = z.object({ node:z.enum(["A","B","shared","unknown"]).optional(), key: rowKey, categoryId: z.string().uuid(), partModelId: z.string().uuid().nullable(), manualPartNumber: partNumberSchema.optional(), quantity: z.number().int().min(0).max(10000), optional: z.boolean(), variable: z.boolean(), alternativeIds: z.array(z.string().uuid()).max(100).default([]), notes: z.string().trim().max(3000).default("") }).refine(row => !row.manualPartNumber || row.variable && !row.partModelId, "مدل دستی فقط برای ردیف متغیر قابل ثبت است.");
export const planSchema = z.object({ draft:z.boolean().optional(), expectedRevision: revision, rows: z.array(planRowSchema).max(300), reason: z.string().trim().min(3).max(3000), approve: z.boolean().default(false) }).refine(v => new Set(v.rows.map(r => r.key)).size === v.rows.length, "کلید ردیف‌های لیست قطعات تکراری است.");
export const decisionSchema = z.object({ expectedRevision: revision, decision: z.enum(["APPROVE", "REJECT"]), note: z.string().trim().min(3).max(3000) });
export function basePlan(rows: BomSnapshotRow[]): PlanRow[] { return rows.map((r, i) => ({ ...r, key: `bom-${i}` })); }
// getRandomValues also works on a LAN HTTP origin where randomUUID may be unavailable.
export function extraRowKey() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16)); bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
  return `extra-${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
export function modelAllowed(row: Pick<PlanRow, "categoryId" | "partModelId" | "variable" | "alternativeIds">, model: { id: string; categoryId: string }) {
  return model.categoryId === row.categoryId && (row.variable || model.id === row.partModelId || row.alternativeIds.includes(model.id));
}
export function assertEntry(row: PlanRow, entry: z.output<typeof entrySchema>, model: { id: string; categoryId: string }) {
  if (entry.slot >= row.quantity || !modelAllowed(row, model)) throw new Error("جایگاه یا مدل قطعه با لیست تأییدشده دستگاه سازگار نیست.");
  if (row.serialPolicy === "REQUIRED" && !entry.serial) throw new Error("سریال این قطعه الزامی است.");
  if (row.serialPolicy === "NONE" && entry.serial) throw new Error("این قطعه بدون سریال تعریف شده است؛ فقط تعداد و تأیید دریافت را ثبت کنید.");
}
export function assertWritable(status: string, action: string, locked: boolean) {
  if (["PAUSED", "CANCELLED"].includes(status)) throw new Error("برای دستگاه متوقف یا لغوشده امکان تغییر قطعات وجود ندارد.");
  if (["INSTALL", "CORRECT"].includes(action) && (locked || ["WAREHOUSE", "DELIVERED"].includes(status))) throw new Error("قطعات این دستگاه نهایی شده‌اند؛ از تعویض قطعه با ثبت علت استفاده کنید.");
}
