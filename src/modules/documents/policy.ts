import { z } from "zod";
import { latinDigits } from "@/lib/date";
export const reason = z.string().trim().min(3).max(3000);
export const linkSchema = z.object({ versionId: z.string().uuid(), target: z.enum(["MODEL", "UNIT", "STEP"]), targetIds: z.array(z.string().uuid()).min(1).max(100), stepKey: z.string().regex(/^[A-Z][A-Z0-9_]{1,39}$/).optional(), expectedStepRevision: z.number().int().min(0).optional(), expectedUnitRevision: z.number().int().min(0).optional(), reason }).superRefine((v, c) => {
  if (new Set(v.targetIds).size !== v.targetIds.length || v.target !== "MODEL" && v.targetIds.length !== 1) c.addIssue({ code: "custom", message: "هدف اتصال تکراری یا نامعتبر است." });
  if (v.target === "MODEL" && !v.stepKey || v.target === "STEP" && (v.expectedStepRevision === undefined || v.expectedUnitRevision === undefined) || v.target === "UNIT" && v.expectedUnitRevision === undefined) c.addIssue({ code: "custom", message: "مرحله یا نسخه اطلاعات هدف را مشخص کنید." });
});
export function normalizeSearch(v: string) { return latinDigits(v.normalize("NFKC")).replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/[\u064b-\u065f\u0670\u200c\u200d]/g, "").toLowerCase().trim().replace(/\s+/g, " "); }
export function oneEdit(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; } else { if (++edits > 1) return false; if (a.length >= b.length) i++; if (b.length >= a.length) j++; } }
  return edits + (i < a.length || j < b.length ? 1 : 0) <= 1;
}
export function previewKind(mime: string) { return mime === "application/pdf" ? "pdf" : ["image/png", "image/jpeg", "image/tiff"].includes(mime) ? "image" : null; }
// DOC-03: one HTTP byte range, bounded to the immutable version's actual size.
export function byteRange(value: string | null, size: number): { start: number; end: number } | null {
  if (!value) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(value); if (!m || !m[1] && !m[2]) throw new Error("Invalid byte range");
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] ? (m[2] ? Math.min(size - 1, Number(m[2])) : size - 1) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start || !m[1] && Number(m[2]) < 1) throw new Error("Unsatisfiable byte range");
  return { start, end };
}
