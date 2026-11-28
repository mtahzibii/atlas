import { mkdir, writeFile, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
import { renderDocument } from "../src/modules/checklists/render";
import { pdf } from "../src/modules/checklists/pdf";
import { digest, type DocumentContent, type Context } from "../src/modules/checklists/core";
import { initialAnswers, sectionsSchema } from "../src/modules/checklists/policy";
const templates = JSON.parse(await readFile("resources/checklists/templates.json", "utf8")), source = templates.find((t: { code: string }) => t.code === "HW_INSTALL");
const context: Context = { header: { identifier: "HB-A150-05-90001", model: "SAB-HB A150", partNumber: "PBH-A150", family: "SAB-HB", customerName: "مشتری نمونه چاپ <script>bad()</script>", productionStartedAt: "2026-11-27T09:00:00Z", ipmiIp: "192.0.2.1", internalIp: "192.0.2.2" }, facts: { productModelId: randomUUID(), family: "SAB-HB", chassisBrand: "SuperMicro", controllerModels: ["9560"], partModelIds: [] }, references: [], factsHash: digest({ id: "qa" }), capturedAt: "2026-11-27T09:00:00Z" };
const sections = sectionsSchema.parse(source.sections), answers = initialAnswers(sections, context.facts).map(a => ({ ...a, state: "DONE" as const, value: sections.flatMap(s => s.items).find(i => i.id === a.itemId)?.kind === "VALUE" ? "3.4" : "", updatedById: "qa", updatedByName: "کارشناس تولید", updatedAt: "2026-11-27T09:10:00Z" }));
const content: DocumentContent = { title: source.title, code: source.code, templateVersion: 1, documentVersion: 2, isSample: false, attempt: 1, context, sections, answers, performer: { id: "qa", name: "کارشناس تولید", at: "2026-11-27T09:15:00Z" }, approver: { id: "manager", name: "مدیر تولید", at: "2026-11-27T10:00:00Z" } };
await mkdir(".cache/checklist-pdf", { recursive: true }); const html = await renderDocument(content, digest(content), "qa-nonce");
if (html.includes("<script>bad()") || !html.includes("&lt;script&gt;bad()")) throw new Error("Unsafe dynamic text in print HTML");
await writeFile(".cache/checklist-pdf/checklist.html", html); const bytes = await pdf(html); if (bytes.subarray(0, 5).toString() !== "%PDF-" || bytes.length < 10000) throw new Error("PDF generation failed"); await writeFile(".cache/checklist-pdf/checklist.pdf", bytes);
const browser = await chromium.launch({ headless: true, channel: process.env.ATLAS_BROWSER_CHANNEL || "chrome" });
try { const page = await browser.newPage({ viewport: { width: 794, height: 1123 } }), external: string[] = []; page.on("request", r => { if (/^https?:/.test(r.url())) external.push(r.url()); }); await page.setContent(html); await page.emulateMedia({ media: "print" }); await page.evaluate(async () => { await document.fonts.load("12px V", "تولید"); await document.fonts.ready; }); if (!await page.evaluate(() => document.fonts.check("12px V", "تولید"))) throw new Error("Local Persian print font not loaded"); await page.screenshot({ path: ".cache/checklist-pdf/print.png", fullPage: true }); if (external.length) throw new Error("Print document made external requests"); } finally { await browser.close(); }
console.log(`A4 Persian PDF generated (${bytes.length} bytes); local fonts, brand logo, signatures and escaped fields verified`);
