import { disabledEditions } from "./editions";
import { ensureAvailable, retiredIds } from "./retirement";
import { accountAccess } from "@/modules/auth/access";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import { transactionLock } from "@/lib/transaction-lock";
import { audit, setAuditActor } from "@/modules/audit/service";
import { requireActor } from "@/modules/auth/service";
import { bomSchema, categorySchema, customerSchema, partSchema, productSchema, type BomSnapshotRow } from "./schemas";

export const contentHash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
// Share the M1 administration lock so role revocation cannot race a catalog write.
export async function catalogMutation<T>(operation: (tx: Prisma.TransactionClient, actorId: string, roles:string[]) => Promise<T>) {
  const actor = await requireActor("catalog.manage");
  return getDb().$transaction(async tx => {
    await transactionLock(tx, "atlas:admin-write");
    const current = await tx.user.findUnique({ where: { id: actor.id }, include: { roles: { include: { role: true } } } });
    if (!current?.active || !accountAccess(current).permissions.includes("catalog.manage")) throw new AppError("دسترسی مدیریت کاتالوگ ندارید.", 403);
    await setAuditActor(tx, actor.id);
    return operation(tx, actor.id, accountAccess(current).roleCodes);
  }, { timeout: 60000 });
}

export async function catalogOverview() {
  const actor = await requireActor();
  const db = getDb();
  const [removedCategories,removedParts,removedProducts,removedBoms]=await Promise.all((["categories","parts","products","boms"] as const).map(kind=>retiredIds(db,kind)));
  const [categories, parts, products, customers, boms, alternatives] = await Promise.all([
    db.partCategory.findMany({ where:{id:{notIn:removedCategories}}, orderBy: { name: "asc" } }),
    db.partModel.findMany({ where:{id:{notIn:removedParts}}, orderBy: { partNumber: "asc" } }),
    db.productModel.findMany({ where:{id:{notIn:removedProducts}}, orderBy: { partNumber: "asc" } }),
    db.customer.findMany({ orderBy: { name: "asc" } }),
    db.bomVersion.findMany({ orderBy: { version: "desc" } }),
    db.partAlternative.findMany(),
  ]);
  const latestVersions:Record<string,number>={};
  for(const b of boms) latestVersions[b.productModelId] ??= b.version;
  const hidden=new Set(removedBoms);
  const disabled=await disabledEditions(db);
  const standard=boms.filter(b=>!disabled.includes(b.version) && !hidden.has(b.id) && !b.customerId && !b.orderReference);
  const configured=new Set(standard.map(b=>b.productModelId));
  return { categories, parts, products:products.filter(p=>configured.has(p.id)),
    unconfigured:actor.permissions.includes("catalog.manage")?products.filter(p=>!configured.has(p.id)):[],
    customers, canImportV2:!disabled.includes(2), latestVersions, boms:standard, alternatives, canDelete:actor.roleCodes.includes("ADMIN"), canManage: actor.permissions.includes("catalog.manage") };
}

export async function saveCategory(input: unknown, id?: string) {
  const data = categorySchema.parse(input);
  if (id) z.string().uuid().parse(id);
  return catalogMutation(async (tx, actorId) => {
    if(id) await ensureAvailable(tx,"categories",id);
    if (id && !await tx.partCategory.findUnique({ where: { id } })) throw new AppError("دسته پیدا نشد.", 404);
    return id ? tx.partCategory.update({ where: { id }, data }) : tx.partCategory.create({ data: { ...data, createdById: actorId } });
  });
}

export async function savePart(input: unknown, id?: string) {
  const { alternativeIds, ...data } = partSchema.parse(input);
  if (id) z.string().uuid().parse(id);
  return catalogMutation(async (tx, actorId) => {
    if(id) await ensureAvailable(tx,"parts",id);
    const category = await tx.partCategory.findUnique({ where: { id: data.categoryId } });
    if (!category?.active) throw new AppError("دسته فعال را انتخاب کنید.");
    const before = id ? await tx.partModel.findUnique({ where: { id } }) : null;
    if (id && !before) throw new AppError("قطعه پیدا نشد.", 404);
    if (data.companyCode) {
      const owner = await tx.partModel.findUnique({ where: { companyCode: data.companyCode }, select: { id: true } });
      if (owner && owner.id !== id) throw new AppError("این کد کالای شرکتی برای قطعه دیگری ثبت شده است.", 409);
    }
    if (id && before?.categoryId !== data.categoryId && await tx.partAlternative.count({ where: { OR: [{ fromId: id }, { toId: id }] } })) throw new AppError("برای تغییر دسته، ابتدا ارتباط جایگزین‌های قطعه را حذف کنید.");
    const ids = [...new Set(alternativeIds)];
    if (id && ids.includes(id)) throw new AppError("قطعه نمی‌تواند جایگزین خودش باشد.");
    if (await tx.partModel.count({ where: { id: { in: ids }, categoryId: data.categoryId, active: true } }) !== ids.length) throw new AppError("جایگزین‌ها باید قطعات فعال از همان دسته باشند.");
    const part = id ? await tx.partModel.update({ where: { id }, data }) : await tx.partModel.create({ data: { ...data, createdById: actorId } });
    await tx.partAlternative.deleteMany({ where: { OR: [{ fromId: part.id }, { toId: part.id }] } });
    for (const other of ids) {
      const [fromId, toId] = [part.id, other].sort();
      await tx.partAlternative.create({ data: { fromId, toId, createdById: actorId } });
    }
    return part;
  });
}

export async function saveProduct(input: unknown, id?: string) {
  const data = productSchema.parse(input);
  if (id) z.string().uuid().parse(id);
  return catalogMutation(async (tx, actorId) => {
    if(id) await ensureAvailable(tx,"products",id);
    const before = id ? await tx.productModel.findUnique({ where: { id } }) : null;
    if (id && !before) throw new AppError("محصول پیدا نشد.", 404);
    if (before && (before.unitType !== data.unitType || before.family !== data.family) && await tx.bomVersion.count({ where: { productModelId: id } })) throw new AppError("خانواده و نوع مدل دارای LOM قابل تغییر نیست.");
    return id ? tx.productModel.update({ where: { id }, data }) : tx.productModel.create({ data: { ...data, createdById: actorId } });
  });
}

export async function saveCustomer(input: unknown, id?: string) {
  const parsed = customerSchema.parse(input);
  if (id) z.string().uuid().parse(id);
  return catalogMutation(async (tx, actorId) => {
    const data = { ...parsed };
    if (data.logoData) {
      try { const { default: sharp } = await import("sharp"); const bytes = Buffer.from(data.logoData.split(",")[1], "base64"), image=sharp(bytes,{limitInputPixels:16000000}); if(!["png","jpeg"].includes((await image.metadata()).format ?? ""))throw new Error(); const png = await image.resize({ width: 400, height: 400, fit: "inside", withoutEnlargement: true }).png().toBuffer(); if (png.length > 256000) throw new Error(); data.logoData = `data:image/png;base64,${png.toString("base64")}`; } catch { throw new AppError("لوگوی معتبر PNG یا JPEG با اندازه مناسب انتخاب کنید."); }
    }
    if (id && !await tx.customer.findUnique({ where: { id } })) throw new AppError("مشتری پیدا نشد.", 404);
    return id ? tx.customer.update({ where: { id }, data }) : tx.customer.create({ data: { ...data, createdById: actorId } });
  });
}

export async function publishBom(tx: Prisma.TransactionClient, actorId: string | null, input: unknown, initialEdition?: 2) {
  const data = bomSchema.parse(input);
  const product = await tx.productModel.findUnique({ where: { id: data.productModelId } });
  if (!product?.active) throw new AppError("مدل محصول فعال را انتخاب کنید.");
  const latest = await tx.bomVersion.findFirst({ where: { productModelId: product.id }, orderBy: { version: "desc" } });
  if ((latest?.version ?? 0) !== data.expectedLatestVersion) throw new AppError("نسخه LOM تغییر کرده است؛ اطلاعات را تازه کنید.", 409);
  let sourceVersion: {id:string;version:number;revision:number} | undefined;
  if (data.derivedFromId) {
    await ensureAvailable(tx,"boms",data.derivedFromId);
    const source = await tx.bomVersion.findUnique({ where: { id: data.derivedFromId } });
    if (source?.productModelId !== product.id) throw new AppError("نسخه مبدأ متعلق به این محصول نیست.");
    if(source.customerId || source.orderReference) throw new AppError("فقط نسخه استاندارد قابل ویرایش است.");
    sourceVersion = source;
  }
  if(data.customerId || data.orderReference) throw new AppError("فقط انتشار نسخه استاندارد مجاز است.");
  const rows = await resolveBomRows(tx, data.rows);
  const { expectedLatestVersion: _, rows: __, publication, ...metadata } = data;
  if (publication === "update" && !sourceVersion) throw new AppError("نسخه مورد نظر را انتخاب کنید.");
  const previous = publication === "update" ? sourceVersion : undefined;
  const hash = contentHash({ ...metadata, rows });
  const version=previous?.version ?? initialEdition ?? ((latest?.version ?? 0) + 1);
  const unavailable=await disabledEditions(tx);
  if(unavailable.includes(version) || (sourceVersion && unavailable.includes(sourceVersion.version)))
    throw new AppError("نسخه LOM غیرفعال است. تنظیمات نسخه‌ها را بررسی کنید.",409);
  const created = await tx.bomVersion.create({ data: { ...metadata, version, revision: previous ? previous.revision + 1 : 1, rows: rows as unknown as Prisma.InputJsonValue, contentHash: hash, createdById: actorId } });
  if (previous) {
    // Keep historical foreign keys intact and invalidate stale editors/order drafts atomically.
    await tx.systemSetting.create({data:{key:"catalog.retired.boms."+previous.id,value:{actorId,replacedBy:created.id}}});
  }
  await audit(tx, actorId, previous ? "BOM_UPDATED" : "BOM_PUBLISHED", "BomVersion", created.id, undefined, { productModelId: product.id, version: created.version, derivedFromId: data.derivedFromId, reason: data.reason });
  return created;
}
export async function resolveBomRows(tx: Prisma.TransactionClient, input: z.output<typeof bomSchema>["rows"]) {
  const rows: BomSnapshotRow[] = [];
  for (const row of input) {
    const category = await tx.partCategory.findUnique({ where: { id: row.categoryId } });
    if (!category?.active) throw new AppError("دسته غیرفعال یا نامعتبر در LOM وجود دارد.");
    const part = row.partModelId ? await tx.partModel.findUnique({ where: { id: row.partModelId } }) : null;
    if (row.partModelId && (!part?.active || part.categoryId !== category.id)) throw new AppError("قطعه پیش‌فرض باید فعال و متعلق به دسته ردیف باشد.");
    const ids = [...new Set(row.alternativeIds)];
    if (row.partModelId && ids.includes(row.partModelId)) throw new AppError("قطعه پیش‌فرض را از جایگزین‌های ردیف حذف کنید.");
    const alternatives = await tx.partModel.findMany({ where: { id: { in: ids }, categoryId: category.id, active: true }, select: { id: true, partNumber: true, name: true }, orderBy: { partNumber: "asc" } });
    if (alternatives.length !== ids.length) throw new AppError("جایگزین ردیف نامعتبر است.");
    if (part) for (const other of ids) {
      const [fromId, toId] = [part.id, other].sort();
      if (!await tx.partAlternative.findUnique({ where: { fromId_toId: { fromId, toId } } })) throw new AppError("ابتدا جایگزین مجاز را در کاتالوگ قطعه تعریف کنید.");
    }
    rows.push({ ...row, alternativeIds: alternatives.map(a => a.id), categoryName: category.name, serialPolicy: category.serialPolicy, requiresTest: category.requiresTest, partNumber: part?.partNumber ?? "", partName: part?.name ?? "", alternatives });
  }
  return rows;
}

export async function saveBom(input: unknown) { return catalogMutation((tx, actorId) => publishBom(tx, actorId, input)); }
