import { z } from "zod";
export const stateNames: Record<string, string> = { NOT_STARTED: "شروع‌نشده", IN_PROGRESS: "در حال انجام", PENDING_APPROVAL: "منتظر تأیید", APPROVED: "تأییدشده", FAILED: "نیازمند اصلاح", SKIPPED: "غیرضروری با تأیید مدیر" };
export const actionNames: Record<string, string> = { COMPLETE: "ثبت و تکمیل مرحله", START: "شروع / تلاش مجدد", SAVE: "ذخیره توضیحات", SUBMIT: "ارسال برای تأیید", APPROVE: "تأیید مرحله", REJECT: "برگشت برای اصلاح", FAIL: "ثبت عدم موفقیت", SKIP: "غیرضروری کردن مرحله", RESET: "بازگرداندن مرحله برای تلاش مجدد توسط مدیر", CHECKLIST: "ثبت چک‌لیست", DOCUMENT: "اتصال یا تغییر نسخه سند", FILE: "بارگذاری سند" };
export const definitionSchema = z.object({ key: z.string().regex(/^[A-Z][A-Z0-9_]{1,39}$/), title: z.string().trim().min(2).max(200), executorRoles: z.array(z.string().regex(/^[A-Z][A-Z0-9_]{2,39}$/)).min(1).max(30), approverRoles: z.array(z.string().regex(/^[A-Z][A-Z0-9_]{2,39}$/)).min(1).max(30), dependencies: z.array(z.string().max(40)).max(30), required: z.boolean().default(true), checklistCode: z.string().regex(/^[A-Z][A-Z0-9_]{1,39}$/).nullable().optional(), fileRequired: z.boolean().default(true), notesRequired: z.boolean().default(false) });
export type StepDefinition = z.output<typeof definitionSchema>;
export const definitionsSchema = z.array(definitionSchema).min(3).max(30).superRefine((steps, ctx) => {
  const keys = steps.map(s => s.key), fail = (message: string) => ctx.addIssue({ code: "custom", message });
  if (new Set(keys).size !== keys.length) fail("کد مراحل نباید تکراری باشد.");
  if (keys[0] !== "ORDER" || keys[1] !== "PARTS" || keys.at(-1) !== "FINAL") fail("دو مرحله اول دریافت سفارش و قطعات و مرحله آخر کنترل نهایی باید حفظ شوند.");
  for (const [index, s] of steps.entries()) {
    if (new Set(s.dependencies).size !== s.dependencies.length || s.dependencies.some(d => !keys.slice(0, index).includes(d))) fail("پیش‌نیاز باید مرحله‌ای قبل از مرحله جاری باشد؛ وابستگی دوری مجاز نیست.");
    if (["ORDER", "PARTS", "FINAL"].includes(s.key) && !s.required) fail("دریافت سفارش، قطعات و کنترل نهایی الزامی هستند.");
    if (s.key === "ORDER" && !s.fileRequired) fail("فرم سفارش تولید همواره الزامی است.");
    if (s.key === "PARTS" && !s.dependencies.includes("ORDER")) fail("دریافت قطعات به تأیید سفارش نیاز دارد.");
  }
  const final = steps.at(-1)!;
  if (steps.some(s => s.required && s.key !== "FINAL" && !final.dependencies.includes(s.key))) fail("کنترل نهایی باید به همه مراحل الزامی وابسته باشد.");
});
const administrators = ["ADMIN", "MANAGER"];
const step = (key: string, title: string, execute: string[], approve: string[], dependencies: string[], fileRequired = true): StepDefinition => ({ key, title, executorRoles: [...administrators, ...execute], approverRoles: [...administrators, ...approve], dependencies, required: true, fileRequired, notesRequired: false });
export const defaultSteps: StepDefinition[] = [
  step("ORDER", "دریافت سفارش تولید", ["PRODUCTION"], [], []),
  step("PARTS", "دریافت قطعات از انبار و ثبت سریال", ["PRODUCTION", "HARDWARE"], ["HARDWARE"], ["ORDER"], false),
  step("HW_INSTALL", "نصب سخت‌افزاری", ["PRODUCTION", "HARDWARE"], ["HARDWARE"], ["PARTS"]),
  step("HW_CHECK", "بررسی صحت نصب سخت‌افزار", ["HARDWARE"], ["HARDWARE"], ["HW_INSTALL"]),
  step("SW_INSTALL", "نصب نرم‌افزار", ["PRODUCTION", "SOFTWARE"], ["SOFTWARE"], ["HW_CHECK"]),
  step("SW_CHECK", "بررسی صحت نصب نرم‌افزار", ["SOFTWARE"], ["SOFTWARE"], ["SW_INSTALL"]),
  step("ATP", "اجرای ATP و تأیید فایل", ["PRODUCTION", "SUPPORT"], ["PRODUCTION"], ["SW_CHECK"]),
  step("DOCUMENTS", "ثبت لاگ و اطلاعات تکمیلی", ["PRODUCTION"], [], ["PARTS"]),
  step("FINAL", "کنترل کیفی نهایی و بسته‌بندی", ["PRODUCTION", "HARDWARE"], [], ["ORDER", "PARTS", "HW_INSTALL", "HW_CHECK", "SW_INSTALL", "SW_CHECK", "ATP", "DOCUMENTS"]),
];
export const templateSchema = z.object({ scopeKey: z.string().regex(/^(DEFAULT|FAMILY:(SAB-HB|SAB-DT|SAB-AF|SAB-VR|SANGold|Enclosure|WipeClone)|MODEL:[0-9a-f-]{36})$/), expectedLatestVersion: z.number().int().min(0), reason: z.string().trim().min(3).max(3000), steps: definitionsSchema });
export const actionSchema = z.object({ expectedRevision: z.number().int().min(0), expectedUnitRevision: z.number().int().min(0), action: z.enum(["START", "SAVE", "SUBMIT", "APPROVE", "REJECT", "FAIL", "SKIP", "RESET", "COMPLETE"]), notes: z.string().trim().max(6000).default(""), reason: z.string().trim().min(3).max(3000), atpExecutor: z.string().trim().max(200).default(""), atpConfirmed: z.boolean().default(false) });
export function completed(status: string) { return status === "APPROVED" || status === "SKIPPED"; }
export function dependenciesReady(def: StepDefinition, steps: { key: string; status: string }[]) { return def.dependencies.every(key => steps.some(s => s.key === key && completed(s.status))); }
export function canRole(roles: string[], permitted: string[]) { return roles.some(role => permitted.includes(role)); }
export function chooseTemplate<T extends { id: string; scopeKey: string; version: number }>(templates: T[], scopeKeys: string[], explicitId?: string): T | undefined {
  if (explicitId) return templates.find(t => t.id === explicitId && scopeKeys.includes(t.scopeKey));
  for (const scope of scopeKeys) { const latest = templates.filter(t => t.scopeKey === scope).sort((a, b) => b.version - a.version)[0]; if (latest) return latest; }
}
export function assertReview(executor: string | null, reviewer: string) { if (!executor || executor === reviewer) throw new Error("انجام‌دهنده و تأییدکننده باید دو فرد متفاوت باشند؛ حتی برای مدیر و ادمین."); }
export function assertMutableUnit(status: string) { if (["PAUSED", "CANCELLED", "WAREHOUSE", "DELIVERED"].includes(status)) throw new Error("در وضعیت فعلی دستگاه امکان تغییر مراحل وجود ندارد."); }
export function assertTransition(state: string, action: string) {
  const allowed: Record<string, string[]> = { COMPLETE: ["IN_PROGRESS", "PENDING_APPROVAL"], RESET: ["IN_PROGRESS", "PENDING_APPROVAL", "APPROVED"], START: ["NOT_STARTED", "FAILED"], SAVE: ["IN_PROGRESS"], SUBMIT: ["IN_PROGRESS"], APPROVE: ["PENDING_APPROVAL"], REJECT: ["PENDING_APPROVAL"], FAIL: ["IN_PROGRESS"], SKIP: ["NOT_STARTED", "IN_PROGRESS", "FAILED", "PENDING_APPROVAL"] };
  if (!allowed[action]?.includes(state)) throw new Error("این عملیات برای وضعیت فعلی مرحله مجاز نیست.");
}
