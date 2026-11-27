import { z } from "zod";

export const families = ["SAB-DT", "SAB-AF", "SAB-HB", "SAB-VR", "SANGold", "WipeClone", "Enclosure"] as const;
export const serialPolicies = ["REQUIRED", "OPTIONAL", "NONE"] as const;
export const normalizePartNumber = (value: string) => value.trim().replace(/\s+/g, "").toUpperCase();
const text = z.string().trim().min(1, "این فیلد الزامی است.").max(300);
export const partNumberSchema = text.transform(normalizePartNumber);
export const categorySchema = z.object({ name: text, serialPolicy: z.enum(serialPolicies), requiresTest: z.boolean(), active: z.boolean().default(true) });
export const partSchema = z.object({ categoryId: z.string().uuid(), partNumber: partNumberSchema, name: text, manufacturer: z.string().trim().max(200).default(""), description: z.string().trim().max(3000).default(""), active: z.boolean().default(true), alternativeIds: z.array(z.string().uuid()).max(100).default([]) });
export const productSchema = z.object({ partNumber: partNumberSchema, name: text.regex(/^[\x20-\x7E]+$/, "نام مدل محصول باید انگلیسی باشد."), family: z.enum(families), unitType: z.enum(["DPE", "DAE"]), chassisBrand: z.enum(["", "SuperMicro", "Chenbro", "Gooxi"]), controllerModel: z.string().trim().max(200).default(""), description: z.string().trim().max(3000).default(""), active: z.boolean().default(true) }).refine(v => (v.family === "Enclosure") === (v.unitType === "DAE"), "مدل Enclosure باید DAE و خانواده‌های دیگر DPE باشند.");
export const customerSchema = z.object({ name: text, code: z.string().trim().max(100).default(""), description: z.string().trim().max(3000).default(""), active: z.boolean().default(true) });
export const bomRowSchema = z.object({ categoryId: z.string().uuid(), partModelId: z.string().uuid().nullable(), quantity: z.number().int().min(0).max(10000), variable: z.boolean(), optional: z.boolean(), alternativeIds: z.array(z.string().uuid()).max(100).default([]), notes: z.string().trim().max(3000).default("") }).refine(v => v.variable || !!v.partModelId, "برای ردیف ثابت قطعه پیش‌فرض را انتخاب کنید.").refine(v => v.optional || v.quantity > 0, "تعداد ردیف الزامی باید بیشتر از صفر باشد.");
export const bomSchema = z.object({ productModelId: z.string().uuid(), expectedLatestVersion: z.number().int().min(0), derivedFromId: z.string().uuid().nullable().default(null), customerId: z.string().uuid().nullable().default(null), orderReference: z.string().trim().max(200).default(""), reason: z.string().trim().min(3, "دلیل تغییر را ثبت کنید.").max(3000), rows: z.array(bomRowSchema).min(1).max(300) }).refine(v => !(v.customerId || v.orderReference) || !!v.derivedFromId, "LOM سفارشی باید از یک نسخه موجود کپی شود.");
export type BomRowInput = z.infer<typeof bomRowSchema>;
export type BomSnapshotRow = BomRowInput & { categoryName: string; serialPolicy: string; requiresTest: boolean; partNumber: string; partName: string; alternatives: { id: string; partNumber: string; name: string }[] };
