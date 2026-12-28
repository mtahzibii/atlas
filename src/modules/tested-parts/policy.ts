import { paginationSchema } from "@/lib/pagination";
import { z } from "zod";
import { jalaliInput, latinDigits } from "../../lib/date";
export const statuses = ["FREE", "INSTALLED", "REMOVED", "DEFECTIVE", "QUARANTINE"] as const;
export const statusNames: Record<string, string> = { FREE: "تست شده (آزاد)", INSTALLED: "نصب‌شده در دستگاه", REMOVED: "خارج‌شده", DEFECTIVE: "معیوب", QUARANTINE: "قرنطینه" };
export const normalizeSerial = (value: string) => latinDigits(value.normalize("NFKC")).trim().toUpperCase();
export function currentJalaliDate(now = new Date()) { const parts = new Intl.DateTimeFormat("fa-IR", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now); return ["year", "month", "day"].map(k => parts.find(p => p.type === k)!.value).join("/"); }
export const serialSchema = z.string().max(256).transform(normalizeSerial).pipe(z.string().min(1, "سریال را وارد کنید.").max(128, "سریال بیش از حد طولانی است.").regex(/^[\x21-\x7e]+$/, "سریال باید لاتین، بدون فاصله و نویسه کنترلی باشد."));
export const batchSchema = z.object({ partModelId: z.string().uuid(), testedAt: jalaliInput, notes: z.string().trim().max(3000).default(""), parts: z.array(z.object({ serial: serialSchema, result: z.enum(["PASS", "FAIL"]), notes: z.string().trim().max(3000).default("") })).min(1).max(500) }).superRefine((batch, context) => {
  const seen = new Set<string>();
  batch.parts.forEach((part, index) => { if (seen.has(part.serial)) context.addIssue({ code: "custom", path: ["parts", index, "serial"], message: "سریال در همین گروه تکراری است." }); seen.add(part.serial); });
});
export const partChangeSchema = z.object({ expectedRevision: z.number().int().min(0), reason: z.string().trim().min(3, "دلیل تغییر را ثبت کنید.").max(3000), serial: serialSchema.optional(), status: z.enum(statuses).optional() }).refine(v => v.serial !== undefined || v.status !== undefined, "نوع تغییر را مشخص کنید.");
export function validateChange(part: { serial: string; status: string; result: string; everInstalled: boolean; installedUnitId: string | null }, change: z.infer<typeof partChangeSchema>) {
  if (change.serial !== undefined && change.serial !== part.serial && (part.everInstalled || part.status === "INSTALLED" || part.installedUnitId)) throw new Error("اصلاح سریال فقط پیش از اولین نصب مجاز است.");
  if (change.status !== undefined && change.status !== part.status) {
    if (change.status === "INSTALLED" || part.status === "INSTALLED" || part.installedUnitId) throw new Error("نصب و خروج از دستگاه باید از بخش تولید و با ثبت دستگاه انجام شود.");
    if (change.status === "REMOVED" && !part.everInstalled) throw new Error("قطعه‌ای که سابقه نصب ندارد، وضعیت خارج‌شده نمی‌گیرد.");
    if (change.status === "FREE" && part.result !== "PASS") throw new Error("قطعه با نتیجه رد نمی‌تواند آزاد باشد.");
  }
}
export const listSchema = z.object({ sort: z.string().max(40).optional(), q: z.string().trim().max(128).default(""), categoryId: z.string().uuid().optional(), partModelId: z.string().uuid().optional(), createdById: z.string().uuid().optional(), status: z.enum(statuses).optional(), result: z.enum(["PASS", "FAIL"]).optional(), from: jalaliInput.optional(), to: jalaliInput.optional(), ...paginationSchema.shape }).refine(v => !v.from || !v.to || v.from <= v.to, "بازه تاریخ معتبر نیست.");
