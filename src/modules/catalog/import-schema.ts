import { z } from "zod";
import { families } from "./schemas";

export const importProductSchema = z.object({ partNumber: z.string().max(300), name: z.string().max(300), family: z.enum(families), unitType: z.enum(["DPE", "DAE"]), chassisBrand: z.enum(["", "SuperMicro", "Chenbro", "Gooxi"]), controllerModel: z.string().max(200), description: z.string().max(3000), source: z.string().max(300), skip: z.boolean().default(false) });
export const importRowSchema = z.object({ productPartNumber: z.string().max(300), category: z.string().max(300), name: z.string().max(300), partNumber: z.string().max(300), quantity: z.number(), variable: z.boolean(), optional: z.boolean(), notes: z.string().max(3000), alternativeName: z.string().max(300), alternativePartNumber: z.string().max(300), source: z.string().max(300), skip: z.boolean().default(false) });
export const importPlanSchema = z.object({ edition: z.literal(2).optional(), products: z.array(importProductSchema).min(1).max(300), rows: z.array(importRowSchema).max(4000), excluded: z.array(z.string().max(500)).max(1000).default([]) });
export type ImportPlan = z.infer<typeof importPlanSchema>;
export type ImportRow = z.infer<typeof importRowSchema>;
export type ImportIssue = { severity: "error" | "warning"; source: string; columns?: string; message: string };
