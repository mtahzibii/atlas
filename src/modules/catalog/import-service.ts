import {disabledEditions} from "./editions";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import { requireActor } from "@/modules/auth/service";
import { audit } from "@/modules/audit/service";
import { inspectImport } from "./excel";
import { retiredIds } from "./retirement";
import { catalogMutation, contentHash, publishBom } from "./service";
import { type ImportIssue, type ImportPlan } from "./import-schema";
import { type BomRowInput } from "./schemas";

async function conflicts(tx: Pick<Prisma.TransactionClient, "partModel" | "productModel" | "partCategory">, plan: ImportPlan, issues: ImportIssue[]) {
  for (const row of plan.rows.filter(r => !r.skip)) {
    const category = await tx.partCategory.findUnique({ where: { name: row.category } });
    if (category && !category.active) issues.push({ severity: "error", source: row.source, message: "دسته موجود غیرفعال است؛ ابتدا آن را در کاتالوگ فعال کنید." });
    for (const pn of [row.partNumber, row.alternativePartNumber].filter(Boolean)) {
      const existing = await tx.partModel.findUnique({ where: { partNumber: pn }, include: { category: true } });
      if (existing && (!existing.active || existing.category.name !== row.category)) issues.push({ severity: "error", source: row.source, message: `قطعه ${pn} غیرفعال است یا دسته متفاوتی دارد.` });
      else if (existing) issues.push({ severity: "warning", source: row.source, message: `قطعه ${pn} از قبل موجود است؛ مشخصات فعلی آن حفظ می‌شود.` });
    }
  }
  for (const product of plan.products.filter(p => !p.skip)) {
    const existing = await tx.productModel.findUnique({ where: { partNumber: product.partNumber } });
    if (existing && (!existing.active || existing.family !== product.family || existing.unitType !== product.unitType)) issues.push({ severity: "error", source: product.source, message: "محصول موجود غیرفعال است یا خانواده/نوع متفاوتی دارد." });
  }
}
export async function previewImport(input: unknown) {
  await requireActor("catalog.manage");
  const report = inspectImport(input);
  if(report.plan.edition && (await disabledEditions(getDb())).includes(report.plan.edition))throw new AppError("نسخه LOM غیرفعال است.",409);
  await conflicts(getDb(), report.plan, report.issues);
  return { ...report, hash: contentHash(report.plan) };
}

export async function commitImport(input: unknown) {
  return catalogMutation((tx, actorId) => applyCatalogImport(tx, actorId, input));
}

// Used by the authenticated importer and the explicitly authorized source-data bootstrap.
export async function applyCatalogImport(tx: Prisma.TransactionClient, actorId: string | null, input: unknown, preserveExistingBoms = false) {
  const report = inspectImport(input);
    const hash = contentHash(report.plan);
    const existing = await tx.catalogImport.findUnique({ where: { contentHash: hash } });
    if (existing) return { alreadyImported: true, summary: existing.summary };
    await conflicts(tx, report.plan, report.issues);
    if (report.issues.some(i => i.severity === "error")) throw new AppError("ورود انجام نشد؛ خطاهای پیش‌نمایش را اصلاح و دوباره بررسی کنید.");
    const categoryIds = new Map<string, string>(), partIds = new Map<string, string>();
    const summary = { productsCreated: 0, partsCreated: 0, bomsCreated: 0, bomsUnchanged: 0, withoutBom: [] as string[], warnings: report.issues.filter(i => i.severity === "warning"), excluded: [...report.plan.excluded, ...report.plan.rows.filter(r => r.skip).map(r => `${r.source}: ${r.category} / ${r.partNumber} — کنارگذاشته‌شده توسط کاربر`), ...report.plan.products.filter(p => p.skip).map(p => `${p.source}: ${p.partNumber} — محصول کنارگذاشته‌شده توسط کاربر`)] };
    for (const row of report.plan.rows.filter(r => !r.skip)) {
      if (!categoryIds.has(row.category)) {
        let category = await tx.partCategory.findUnique({ where: { name: row.category } });
        if (!category) category = await tx.partCategory.create({ data: { name: row.category, serialPolicy: /cable|heat sink|caddy|bezel|airshroud/i.test(row.category) ? "NONE" : "REQUIRED", requiresTest: /^(CPU|RAM|Motherboard|HDD|SSD)/i.test(row.category), createdById: actorId } });
        categoryIds.set(row.category, category.id);
      }
      for (const [pn, name] of [[row.partNumber, row.name], [row.alternativePartNumber, row.alternativeName]]) if (pn && !partIds.has(pn)) {
        let part = await tx.partModel.findUnique({ where: { partNumber: pn } });
        if (!part) {
          part = await tx.partModel.create({ data: { partNumber: pn, name, categoryId: categoryIds.get(row.category)!, description: row.notes, createdById: actorId } });
          summary.partsCreated++;
        }
        partIds.set(pn, part.id);
      }
      if (row.partNumber && row.alternativePartNumber) {
        const [fromId, toId] = [partIds.get(row.partNumber)!, partIds.get(row.alternativePartNumber)!].sort();
        await tx.partAlternative.upsert({ where: { fromId_toId: { fromId, toId } }, create: { fromId, toId, createdById: actorId }, update: {} });
      }
    }
    const removedVersions=await retiredIds(tx,"boms");
    for (const product of report.plan.products.filter(p => !p.skip)) {
      let model = await tx.productModel.findUnique({ where: { partNumber: product.partNumber } });
      if (!model) {
        const { source: _, skip: __, ...data } = product;
        model = await tx.productModel.create({ data: { ...data, createdById: actorId } });
        summary.productsCreated++;
      } else if (preserveExistingBoms) {
        const missing = Object.fromEntries((["name", "description", "chassisBrand", "controllerModel"] as const).filter(key => !model![key] && product[key]).map(key => [key, product[key]]));
        if (Object.keys(missing).length) model = await tx.productModel.update({ where: { id: model.id }, data: missing });
      }
      const sourceRows = report.plan.rows.filter(r => !r.skip && r.productPartNumber === product.partNumber);
      if (!sourceRows.length) { summary.withoutBom.push(product.partNumber); continue; }
      let rows: BomRowInput[] = sourceRows.map(r => ({ categoryId: categoryIds.get(r.category)!, partModelId: partIds.get(r.partNumber) ?? null, quantity: r.quantity, optional: r.optional, variable: r.variable, alternativeIds: r.alternativePartNumber ? [partIds.get(r.alternativePartNumber)!] : [], notes: r.notes }));
      const edition = report.plan.edition;
      const latest = await tx.bomVersion.findFirst({ where: { version:edition, id:{notIn:removedVersions}, productModelId: model.id, customerId: null, orderReference: "" }, orderBy: { version: "desc" } });
      if (latest && preserveExistingBoms) {
        const previous = latest.rows as unknown as BomRowInput[];
        const additions = rows.filter(row => !previous.some(old => old.categoryId === row.categoryId));
        if (!additions.length) { summary.bomsUnchanged++; continue; }
        // Append a version with missing categories only; preserve operator choices and old passports.
        rows = [...previous, ...additions];
      }
      const comparable = (value: unknown) => (value as BomRowInput[]).map(r => ({ categoryId: r.categoryId, partModelId: r.partModelId, quantity: r.quantity, optional: r.optional, variable: r.variable, alternativeIds: r.alternativeIds, notes: r.notes }));
      if (latest && JSON.stringify(comparable(latest.rows)) === JSON.stringify(rows)) { summary.bomsUnchanged++; continue; }
      const newest = await tx.bomVersion.findFirst({ where: { productModelId: model.id }, orderBy: { version: "desc" } });
      if (edition && !latest && await tx.bomVersion.count({where:{productModelId:model.id,version:edition}}))
        throw new AppError("نسخه دوم حذف شده یا غیراستاندارد است. مدل " + product.partNumber + " را بررسی کنید.",409);
      await publishBom(tx, actorId, { publication:edition && latest ? "update" : "new", productModelId: model.id, expectedLatestVersion: newest?.version ?? 0, derivedFromId: latest?.id ?? null, reason: preserveExistingBoms ? "ورود اطلاعات مشخص Excel؛ تکمیل دسته‌های مفقود با حفظ انتخاب‌های قبلی" : "ورود تأییدشده از Excel", rows }, edition);
      summary.bomsCreated++;
    }
    const imported = await tx.catalogImport.create({ data: { contentHash: hash, summary: summary as unknown as Prisma.InputJsonValue, createdById: actorId } });
    await audit(tx, actorId, "CATALOG_IMPORTED", "CatalogImport", imported.id, undefined, summary);
    return { alreadyImported: false, summary };
}
