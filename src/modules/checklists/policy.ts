import { z } from "zod";
export const checklistDefaults: Record<string, string> = { HW_INSTALL: "HW_INSTALL", HW_CHECK: "HW_CHECK", SW_INSTALL: "SW_INSTALL", SW_CHECK: "SW_CHECK", FINAL: "FINAL" };
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,60}$/);
export const conditionSchema = z.object({ families: z.array(z.string().max(40)).max(10).default([]), productModelIds: z.array(z.string().uuid()).max(100).default([]), chassisBrands: z.array(z.enum(["SuperMicro", "Chenbro", "Gooxi"])).max(3).default([]), controllerModels: z.array(z.string().trim().min(1).max(100)).max(30).default([]), partModelIds: z.array(z.string().uuid()).max(100).default([]) });
export const itemSchema = z.object({ id, text: z.string().trim().min(2).max(1200), kind: z.enum(["CHECK", "VALUE", "NOTE"]), required: z.boolean().default(true), allowNa: z.boolean().default(true), help: z.string().trim().max(3000).default(""), expectedVersion:z.string().trim().min(1).max(120).optional(), valueLabel: z.string().trim().max(200).default(""), valueType: z.enum(["TEXT", "IP", "NUMBER"]).default("TEXT"), condition: conditionSchema.default({ families: [], productModelIds: [], chassisBrands: [], controllerModels: [], partModelIds: [] }), referenceKey: z.string().regex(/^[A-Z][A-Z0-9_]{0,49}$/).nullable().default(null), referencePartModelId: z.string().uuid().nullable().default(null) });
export const sectionsSchema = z.array(z.object({ id, title: z.string().trim().min(2).max(200), items: z.array(itemSchema).min(1).max(100) })).min(1).max(30).superRefine((sections, ctx) => {
  const items = sections.flatMap(s => s.items);
  if (items.length > 400 || new Set(items.map(i => i.id)).size !== items.length || new Set(sections.map(s => s.id)).size !== sections.length) ctx.addIssue({ code: "custom", message: "شناسه بخش‌ها و آیتم‌ها باید یکتا و تعداد آیتم‌ها حداکثر ۴۰۰ باشد." });
  if (!items.some(i => i.kind !== "NOTE" && i.required)) ctx.addIssue({ code: "custom", message: "حداقل یک آیتم عملیاتی الزامی لازم است." });
});
export type Sections = z.output<typeof sectionsSchema>;
export type Item = Sections[number]["items"][number];
export const templateSchema = z.object({ code: z.string().regex(/^[A-Z][A-Z0-9_]{1,39}$/), scopeKey: z.string().regex(/^(DEFAULT|FAMILY:(SAB-HB|SAB-DT|SAB-AF|SAB-VR|SANGold|Enclosure|WipeClone)|MODEL:[0-9a-f-]{36})$/), expectedLatestVersion: z.number().int().min(0), title: z.string().trim().min(2).max(200), isSample: z.boolean().default(false), reason: z.string().trim().min(3).max(3000), sections: sectionsSchema });
export const referenceSchema = z.object({ partModelId: z.string().uuid(), expectedLatestVersion: z.number().int().min(0), reason: z.string().trim().min(3).max(3000), values: z.array(z.object({ key: z.string().regex(/^[A-Z][A-Z0-9_]{0,49}$/), label: z.string().trim().min(1).max(100), value: z.string().trim().min(1).max(500) })).min(1).max(50) }).refine(v => new Set(v.values.map(r => r.key)).size === v.values.length, "کلید مرجع تکراری است.");
export const answerSchema = z.object({ itemId: id, state: z.enum(["PENDING", "DONE", "FAILED", "NA"]), value: z.string().trim().max(2000).default(""), note: z.string().trim().max(3000).default("") });
export type Answer = z.output<typeof answerSchema> & { updatedAt?: string; updatedById?: string | null; updatedByName?: string; automatic?: boolean };
export type Facts = { productModelId: string; family: string; chassisBrand: string; controllerModels: string[]; partModelIds: string[] };
export function applicability(item: Item, facts: Facts): "APPLIES" | "NA" | "UNKNOWN" {
  let unknown = false;
  const tests: [string[], string[]][] = [[item.condition.families, facts.family ? [facts.family] : []], [item.condition.productModelIds, [facts.productModelId]], [item.condition.chassisBrands, facts.chassisBrand ? [facts.chassisBrand] : []], [item.condition.partModelIds, facts.partModelIds]];
  for (const [wanted, actual] of tests) if (wanted.length) { if (!actual.length) unknown = true; else if (!wanted.some(x => actual.includes(x))) return "NA"; }
  if (item.condition.controllerModels.length) { const normalize = (s: string) => s.normalize("NFKC").toUpperCase().replace(/[\s_-]/g, ""); if (!facts.controllerModels.length) unknown = true; else if (!item.condition.controllerModels.some(w => facts.controllerModels.some(a => normalize(a).includes(normalize(w))))) return "NA"; }
  return unknown ? "UNKNOWN" : "APPLIES";
}
export function initialAnswers(sections: Sections, facts: Facts): Answer[] { return sections.flatMap(s => s.items).filter(i => i.kind !== "NOTE").map(i => ({ itemId: i.id, state: applicability(i, facts) === "NA" ? "NA" : "PENDING", value: "", note: applicability(i, facts) === "NA" ? "طبق شرط قالب، برای این دستگاه کاربرد ندارد." : "", automatic: applicability(i, facts) === "NA" })); }
export function assertAnswers(sections: Sections, facts: Facts, answers: Answer[], complete = false) {
  const items = sections.flatMap(s => s.items), keys = new Set<string>();
  for (const a of answers) {
    const item = items.find(i => i.id === a.itemId);
    if (!item || item.kind === "NOTE" || keys.has(a.itemId)) throw new Error("آیتم ناشناخته یا تکراری در پاسخ‌ها وجود دارد."); keys.add(a.itemId);
    if (applicability(item, facts) === "NA") { if (a.state !== "NA") throw new Error("آیتم خودکار نامرتبط قابل تغییر نیست."); continue; }
    // Manual NA is a reviewed, not-required item; legacy FAILED remains a failure.
    if (a.state === "DONE" && item.kind === "VALUE" && (complete || a.value.trim())) {
      if (!a.value.trim()) throw new Error("مقدار آیتم تکمیل‌شده را وارد کنید.");
      if (item.valueType === "IP" && !z.ipv4().safeParse(a.value).success && !z.ipv6().safeParse(a.value).success) throw new Error("نشانی IP معتبر وارد کنید.");
      if (item.valueType === "NUMBER" && !Number.isFinite(Number(a.value))) throw new Error("مقدار عددی معتبر وارد کنید.");
    }
  }
  if (complete && answers.some(a => a.state === "FAILED")) throw new Error("آیتم مردود باید پیش از تکمیل اصلاح شود.");
  if (complete && items.some(i => i.kind !== "NOTE" && applicability(i, facts) !== "NA" && !answers.some(a => a.itemId === i.id && (a.state === "DONE" || a.state === "NA")))) throw new Error("تمام آیتم‌های مرتبط چک‌لیست باید انجام شده باشند.");
}
