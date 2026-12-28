import { z } from "zod";
import { bomRowSchema } from "@/modules/catalog/schemas";
import { jalaliInput } from "../../lib/date";
export function canReceiveInWarehouse(status:string){return ["WAITING","IN_PRODUCTION","RETURNED","DELIVERED"].includes(status);}
export const unitStatuses = ["WAITING", "IN_PRODUCTION", "PAUSED", "CANCELLED", "WAREHOUSE", "DELIVERED", "RETURNED"] as const;
export const unitStatusNames: Record<string, string> = { WAITING: "در انتظار شروع", IN_PRODUCTION: "در حال تولید", PAUSED: "متوقف", CANCELLED: "لغو", WAREHOUSE: "تحویل‌شده به انبار", DELIVERED: "تحویل‌شده به مشتری", RETURNED: "برگشتی" };
export const orderStatusNames: Record<string, string> = { WAITING: "در انتظار", IN_PRODUCTION: "در حال تولید", PAUSED: "متوقف", CANCELLED: "لغو", COMPLETED: "تکمیل" };
export function orderStatus(states: string[], explicitlyCancelled = false) {
  if (explicitlyCancelled) return "CANCELLED";
  const active = states.filter(s => s !== "CANCELLED");
  if (!active.length) return states.length ? "CANCELLED" : "WAITING";
  if (active.every(s => ["WAREHOUSE", "DELIVERED"].includes(s))) return "COMPLETED";
  if (active.some(s => ["IN_PRODUCTION", "RETURNED"].includes(s))) return "IN_PRODUCTION";
  if (active.some(s => s === "PAUSED")) return "PAUSED";
  return "WAITING";
}
export const purposeDefaults = [
  { code: "INTERNAL_USE", name: "استفاده داخلی", requiresCustomer: false },
  { code: "INTERNAL_TEST", name: "تست داخلی", requiresCustomer: false },
  { code: "CUSTOMER_ORDER", name: "سفارش مشتری", requiresCustomer: true }, { code: "PREPRODUCTION", name: "پیش‌تولید", requiresCustomer: false },
  { code: "EXHIBITION", name: "نمایشگاه", requiresCustomer: false }, { code: "TEMPORARY_ORDER", name: "سفارش موقت", requiresCustomer: true }, { code: "CUSTOMER_TEST", name: "تست مشتری", requiresCustomer: true },
];
export function purposeNeedsCustomer(purpose: { code: string; requiresCustomer: boolean } | undefined) {
  const builtin = purposeDefaults.find(p => p.code === purpose?.code);
  return builtin?.requiresCustomer ?? purpose?.requiresCustomer ?? false;
}
export function canAllocateWithoutOrder(purpose: { code: string; requiresCustomer: boolean; active: boolean }) {
  return purpose.active && (purpose.code === "CUSTOMER_TEST" || !purposeNeedsCustomer(purpose));
}

export const cancellationAllocationsSchema = z.array(z.union([
  z.strictObject({ unitId: z.string().uuid(), purposeId: z.string().uuid() }),
  z.strictObject({ unitId: z.string().uuid(), customerId: z.string().uuid(), targetOrderId: z.string().uuid() }),
]));
export const familyCodes = { "SAB-HB": "HB", "SAB-DT": "DT", "SAB-AF": "AF", SANGold: "GD", "SAB-VR": "VR", Enclosure: "EN", WipeClone: "" };
export const identifierDefaults = { serialTemplate:"{model}-{year}{month}-{sequence}", serialWidth:4, template: "{family}-{model}-{year}-{sequence}", sequenceWidth: 5, familyCodes };
const code = z.string().regex(/^[A-Z][A-Z0-9]{0,7}$/);
export const identifierConfigSchema = z.object({
  serialWidth:z.number().int().min(1).max(8).default(4),
  serialTemplate:z.string().trim().min(1).max(90).refine(t=>
    ["model","sequence"].every(k=>t.includes("{"+k+"}")) &&
    ["model","year","month","sequence"].every(k=>t.split("{"+k+"}").length<=2) &&
    /^[A-Za-z0-9_-]*$/.test(t.replace(/\{(model|year|month|sequence)\}/g,"")),
    "مدل و شمارنده الزامی‌اند. هر بخش را فقط یک بار وارد کنید.").default(identifierDefaults.serialTemplate),
  template: z.string().min(1).max(120).refine(v => ["family", "model", "year", "sequence"].every(k => v.split(`{${k}}`).length === 2) && /^[A-Z0-9-]*$/.test(v.replace(/\{(family|model|year|sequence)\}/g, "")), "الگو باید هر چهار بخش خانواده، مدل، سال و شمارنده را دقیقاً یک بار داشته باشد."), sequenceWidth: z.number().int().min(5).max(8), familyCodes: z.object({ "SAB-HB": code, "SAB-DT": code, "SAB-AF": code, SANGold: code, "SAB-VR": code, Enclosure: code, WipeClone: z.union([z.literal(""), code]).default("") }) }).refine(v => new Set(Object.values(v.familyCodes).filter(Boolean)).size === Object.values(v.familyCodes).filter(Boolean).length, "کد خانواده‌ها باید متفاوت باشد.");
export function jalaliYear(now = new Date()) { return Number(new Intl.DateTimeFormat("en-US-u-ca-persian", { year: "numeric", timeZone: "Asia/Tehran" }).formatToParts(now).find(p => p.type === "year")!.value); }
// The parent at issuance is part of the production record. Later transfers only change the live relation.
export function daeIdentifier(own: string, parent: string) {
  return own + "_DPE_" + parent;
}
export function unitIdentifier(product: { family: string; partNumber: string }, year: number, sequence: number, config = identifierDefaults) {
  const family = config.familyCodes[product.family as keyof typeof familyCodes];
  const model = product.partNumber;
  if (!family) throw new Error("کد شناسه این نوع محصول را در تنظیمات تولید ثبت کنید.");
  if (!/^[A-Z0-9][A-Z0-9-]{0,39}$/.test(model)) throw new Error("کد مدل برای صدور شناسه معتبر نیست؛ پارت‌نامبر محصول را بررسی کنید.");
  if (!Number.isInteger(sequence) || sequence < 1 || sequence >= 10 ** config.sequenceWidth) throw new Error("ظرفیت شمارنده سال تکمیل شده است.");
  const values = { family, model: model.startsWith(family+"-") ? model.slice(family.length+1) : model, year: String(year).slice(-2), sequence: String(sequence).padStart(config.sequenceWidth, "0") };
  return config.template.replace(/\{(family|model|year|sequence)\}/g, (_, key: keyof typeof values) => values[key]);
}
export const purposeSchema = z.object({ name: z.string().trim().min(1).max(200), code: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_]{2,39}$/), requiresCustomer: z.boolean(), active: z.boolean().default(true) });
export const orderSchema = z.object({ existingOrderId: z.string().uuid().optional(), expectedOrderRevision: z.number().int().min(0).optional(), number: z.string().normalize("NFKC").trim().toUpperCase().max(80).regex(/^[^\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]*$/).default(""), productionNumber: z.string().normalize("NFKC").trim().toUpperCase().max(80).regex(/^[^\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]*$/).default(""), customerId: z.string().uuid().nullable().default(null), customerName: z.string().normalize("NFKC").trim().max(300).default(""), purposeId: z.string().uuid(), priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).default("NORMAL"), dueAt: z.union([z.literal(""), jalaliInput]).optional(), notes: z.string().trim().max(3000).default(""), lines: z.array(z.object({ productionId: z.number().int().positive().max(99999999).optional(), productModelId: z.string().uuid(), bomVersionId: z.string().uuid(), quantity: z.number().int().min(1).max(100).default(1), customRows: z.array(bomRowSchema).min(1).max(300).optional(), parentUnitId: z.string().uuid().nullable().default(null), parentLineIndex: z.number().int().min(0).max(19).nullable().default(null), parentUnitIndex: z.number().int().min(0).max(99).default(0) }).refine(l => !(l.parentUnitId && l.parentLineIndex !== null), "فقط یک والد انتخاب کنید.")).min(1).max(20) }).refine(v => v.lines.reduce((n, l) => n + l.quantity, 0) <= 100, "در هر ثبت حداکثر ۱۰۰ دستگاه مجاز است.");
export const createOrderSchema = z.object({ order: orderSchema, expectedIdentifiers: z.array(z.string().max(365)).min(1).max(100), confirmIdentifiers: z.literal(true, { error: "شناسه‌های پیشنهادی را تأیید کنید." }), acknowledgeGaps: z.boolean().default(false) });
const ip = z.string().trim().max(45).refine(v => !v || z.ipv4().safeParse(v).success || z.ipv6().safeParse(v).success, "نشانی IP معتبر وارد کنید.");
export const unitEditSchema = z.object({ labelSerial: z.string().trim().min(1).max(200).optional(), expectedRevision: z.number().int().min(0), ipmiIp: ip, internalIp: ip, notes: z.string().trim().max(3000), reason: z.string().trim().min(3).max(3000) });
export const orderEditSchema = z.object({ expectedRevision: z.number().int().min(0), priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]), dueAt: z.union([z.literal(""), jalaliInput]), notes: z.string().trim().max(3000), reason: z.string().trim().min(3).max(3000) });
export const actionSchema = z.object({ expectedRevision: z.number().int().min(0), targetStatus:z.enum(["WAITING","IN_PRODUCTION","WAREHOUSE","PAUSED","RETURNED"]).optional(), action: z.enum(["SET_STATUS","START", "PAUSE", "RESUME", "CANCEL", "ASSIGN", "TRANSFER", "ALLOCATE", "REPARENT", "DELIVER", "RETURN"]), reason: z.string().trim().min(3, "دلیل عملیات را وارد کنید.").max(3000), customerId: z.string().uuid().nullable().optional(), purposeId: z.string().uuid().optional(), targetOrderId: z.string().uuid().optional(), parentId: z.string().uuid().nullable().optional(), confirmCancellation: z.boolean().default(false) }).refine(v => v.action !== "CANCEL" || v.confirmCancellation, "لغو تولید را صریحاً تأیید کنید.");
export function transition(status: string, action: string, pausedFrom: string | null) {
  if (action === "START" && ["WAITING", "RETURNED"].includes(status)) return "IN_PRODUCTION";
  if (action === "PAUSE" && ["WAITING", "IN_PRODUCTION", "RETURNED"].includes(status)) return "PAUSED";
  if (action === "RESUME" && status === "PAUSED" && ["WAITING", "IN_PRODUCTION", "RETURNED"].includes(pausedFrom ?? "")) return pausedFrom!;
  if (action === "CANCEL" && unitStatuses.includes(status as typeof unitStatuses[number]) && status !== "CANCELLED") return "CANCELLED";
  if (action === "DELIVER" && status === "WAREHOUSE") return "DELIVERED";
  if (action === "RETURN" && status === "DELIVERED") return "RETURNED";
  throw new Error("این عملیات در وضعیت فعلی مجاز نیست.");
}
