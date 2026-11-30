import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
const state = vi.hoisted(() => ({ db: null as PGlite | null }));
vi.mock("@/lib/db", () => ({ getDb: () => ({ $queryRaw: async (q: { text: string; values: unknown[] }) => (await state.db!.query(q.text, q.values)).rows }) }));
vi.mock("@/modules/auth/service", () => ({ requireActor: async () => ({ id: "sql-user", permissions: ["documents.manage"] }) }));
import { globalSearch } from "../src/modules/search/service";
const id = (n: number) => `80000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [user, reviewer, product, bom, purpose, order, line, unit, run, legacyStep, nextStep, file, document, version, guide] = Array.from({ length: 15 }, (_, i) => id(i + 1));
beforeAll(async () => {
  state.db = new PGlite(); const db = state.db;
  const migrations = (await readdir("prisma/migrations")).filter(v => /^\d/.test(v)).sort();
  const boundary = migrations.find(n => n.includes("m8_documents_search")); if (!boundary) throw new Error("M8 migration is missing");
  for (const migration of migrations.filter(n => n < boundary)) await db.exec(await readFile(`prisma/migrations/${migration}/migration.sql`, "utf8"));
  // Real pre-M8 rows exercise the migration against an already submitted stage.
  await db.exec(`
    INSERT INTO "User"(id,username,"displayName","passwordHash","updatedAt") VALUES ('${user}','sql_operator','SQL Operator','test-only',now()),('${reviewer}','sql_reviewer','SQL Reviewer','test-only',now());
    INSERT INTO "ProductModel"(id,"partNumber",name,family,"updatedAt") VALUES('${product}','PBH-SQL-123','SQL model','SAB-HB',now());
    INSERT INTO "BomVersion"(id,"productModelId",version,reason,rows,"contentHash") VALUES('${bom}','${product}',1,'SQL fixture','[{}]',repeat('b',64));
    INSERT INTO "ProductionPurpose"(id,code,name,"requiresCustomer","updatedAt") VALUES('${purpose}','SQL_FIXTURE','SQL fixture',false,now());
    INSERT INTO "ProductionOrder"(id,number,"purposeId","createdById","updatedAt") VALUES('${order}','SQL-ORDER-123','${purpose}','${user}',now());
    INSERT INTO "ProductionOrderLine"(id,"orderId",position,"productModelId","bomVersionId",quantity) VALUES('${line}','${order}',0,'${product}','${bom}',1);
    INSERT INTO "ProductionUnit"(id,identifier,"identifierYear","identifierSequence","orderId","orderLineId",ordinal,"productModelId","bomVersionId","productSnapshot","unitType","purposeId","createdById","updatedAt") VALUES('${unit}','SQL-UNIT-123',1405,1,'${order}','${line}',0,'${product}','${bom}','{"partNumber":"PBH-SQL-123","family":"SAB-HB"}','DPE','${purpose}','${user}',now());
    INSERT INTO "WorkflowRun"(id,"unitId",cycle,"templateId","createdById",reason) SELECT '${run}','${unit}',1,id,'${user}','SQL fixture' FROM "WorkflowTemplate" WHERE "scopeKey"='DEFAULT' ORDER BY version DESC LIMIT 1;
    INSERT INTO "WorkflowStep"(id,"runId",key,position,definition,status,attempt,"performedById","startedAt") VALUES('${legacyStep}','${run}','DOCUMENTS',0,'{"key":"DOCUMENTS"}','IN_PROGRESS',1,'${user}',now());
    INSERT INTO "WorkflowStep"(id,"runId",key,position,definition) VALUES('${nextStep}','${run}','HW_INSTALL',1,'{"key":"HW_INSTALL"}');
    INSERT INTO "WorkflowFile"(id,"stepId",attempt,title,name,size,"mimeType",sha256,"createdById") VALUES('${file}','${legacyStep}',1,'Legacy evidence','legacy.pdf',12,'application/pdf',repeat('c',64),'${user}');
    UPDATE "WorkflowStep" SET status='PENDING_APPROVAL',"submittedAt"=now(),evidence=repeat('d',64),revision=revision+1 WHERE id='${legacyStep}';
  `);
  for (const migration of migrations.filter(n => n >= boundary)) await db.exec(await readFile(`prisma/migrations/${migration}/migration.sql`, "utf8"));
}, 60000);
afterAll(async () => { await state.db?.close(); });
describe("M8 embedded PostgreSQL migration and document guards", () => {
  it("backfills the current order and allows a device to leave it without changing its production origin", async () => {
    const db=state.db!;
    const original=await db.query<{orderId:string;currentOrderId:string}>('SELECT "orderId","currentOrderId" FROM "ProductionUnit" WHERE id=$1',[unit]);
    expect(original.rows[0]).toEqual({orderId:order,currentOrderId:order});
    await db.transaction(async tx=>{
      await tx.query('UPDATE "ProductionUnit" SET "currentOrderId"=NULL WHERE id=$1',[unit]);
      expect((await tx.query('SELECT id FROM "ProductionUnit" WHERE "currentOrderId"=$1',[order])).rows).toHaveLength(0);
      expect((await tx.query('SELECT "orderId" FROM "ProductionUnit" WHERE id=$1',[unit])).rows).toEqual([{orderId:order}]);
      await tx.query('UPDATE "ProductionUnit" SET "currentOrderId"=$1 WHERE id=$2',[order,unit]);
    });
  });
  it("preserves a submitted M6 file, actor and path without rewriting or re-signing it", async () => {
    const result = await state.db!.query<{ legacyFileId: string; storageArea: string; version: number; target: string }>('SELECT v."legacyFileId",v."storageArea",v.version,l.target FROM "DocumentVersion" v JOIN "DocumentLink" l ON l."versionId"=v.id WHERE v.id=$1', [file]);
    expect(result.rows).toEqual([{ legacyFileId: file, storageArea: "WORKFLOW", version: 1, target: "STEP" }]);
    expect((await state.db!.query('SELECT * FROM "DocumentSubmission"')).rows).toHaveLength(0);
    await expect(state.db!.exec(`INSERT INTO "DocumentLinkRemoval"(id,"linkId",reason,"createdById") SELECT '${id(25)}',id,'tamper legacy','${user}' FROM "DocumentLink" WHERE "versionId"='${file}'`)).rejects.toThrow(/immutable/);
  });
  it("matches normalized identifiers and one typo on PostgreSQL, including 600 inputs", async () => {
    const r = await state.db!.query<{ text: string; matched: boolean; typo: boolean }>("SELECT atlas_search_text('  كيان‌ ۱۲٣ ') text,atlas_search_match('SQL-UNIT-123','sql-unit-۱۲۳') matched,atlas_search_match('SQL-UNIT-123','SQL-UNIT-12X') typo");
    expect(r.rows[0]).toEqual({ text: "کیان 123", matched: true, typo: true });
    expect((await state.db!.query<{ count: number }>("SELECT count(*)::int count FROM generate_series(1,600) g WHERE atlas_search_match('PART-'||g::text,'PART-'||g::text)")).rows[0].count).toBe(600);
  });
  it("pins shared versions, prevents guides from becoming evidence and freezes submitted attachments", async () => {
    const db = state.db!;
    await db.exec(`INSERT INTO "Document"(id,title,"createdById") VALUES('${document}','Shared procedure','${user}');
      INSERT INTO "DocumentVersion"(id,"documentId",version,title,reason,name,size,"mimeType",sha256,"storageArea","createdById") VALUES('${version}','${document}',1,'Procedure 1','SQL version fixture','guide.pdf',12,'application/pdf',repeat('e',64),'DOCUMENT','${user}');
      INSERT INTO "DocumentLink"(id,"versionId",target,purpose,"productModelId","stepKey",reason,"createdById") VALUES('${guide}','${version}','MODEL','GUIDE','${product}','HW_INSTALL','SQL model fixture','${user}');
      INSERT INTO "DocumentLink"(id,"versionId",target,purpose,"stepId",attempt,"sourceLinkId",reason,"createdById") VALUES('${id(30)}','${version}','STEP','GUIDE','${nextStep}',0,'${guide}','SQL frozen guide','${user}');
      UPDATE "WorkflowStep" SET status='IN_PROGRESS',attempt=1,"performedById"='${user}',"startedAt"=now(),revision=revision+1 WHERE id='${nextStep}';
      INSERT INTO "DocumentLink"(id,"versionId",target,purpose,"stepId",attempt,"sourceLinkId",reason,"createdById") VALUES('${id(31)}','${version}','STEP','GUIDE','${nextStep}',1,'${id(30)}','SQL attempt guide','${user}');`);
    await expect(db.exec(`INSERT INTO "DocumentLink"(id,"versionId",target,purpose,"stepId",attempt,reason,"createdById") VALUES('${id(32)}','${version}','STEP','EVIDENCE','${nextStep}',1,'bypass ATP evidence','${user}')`)).rejects.toThrow(/Shared guides/);
    await db.exec(`UPDATE "WorkflowStep" SET status='PENDING_APPROVAL',"submittedAt"=now(),evidence=repeat('f',64),revision=revision+1 WHERE id='${nextStep}';
      INSERT INTO "DocumentSubmission"(id,"stepId",attempt,links,sha256,"createdById") VALUES('${id(33)}','${nextStep}',1,'[]',repeat('f',64),'${user}');
      INSERT INTO "DocumentVersion"(id,"documentId",version,title,reason,name,size,"mimeType",sha256,"storageArea","createdById") VALUES('${id(34)}','${document}',2,'Procedure 2','SQL new version','guide-2.pdf',14,'application/pdf',repeat('f',64),'DOCUMENT','${user}');`);
    expect((await db.query<{ versionId: string }>('SELECT "versionId" FROM "DocumentLink" WHERE id=$1', [id(31)])).rows[0].versionId).toBe(version);
    await expect(db.exec(`INSERT INTO "DocumentLinkRemoval"(id,"linkId",reason,"createdById") VALUES('${id(35)}','${id(31)}','tamper after submit','${user}')`)).rejects.toThrow(/immutable/);
    await expect(db.exec(`UPDATE "DocumentVersion" SET name='tampered' WHERE id='${version}'`)).rejects.toThrow(/immutable/);
    await expect(db.exec(`UPDATE "DocumentSubmission" SET links='[1]' WHERE id='${id(33)}'`)).rejects.toThrow(/immutable/);
  });
  it("executes the real parameterized global search across all entity tables without sensitive fields", async () => {
    const result = await globalSearch("SQL-UNIT-۱۲۳"); expect(result.items.some(i => i.kind === "units" && i.id === unit)).toBe(true);
    const docs = await globalSearch("Legacy"); expect(docs.items.some(i => i.kind === "documents" && i.id === file)).toBe(true);
    const names = await globalSearch("sql_operator"); expect(names.items.some(i => i.kind === "users")).toBe(true); expect(names.items.filter(i => i.kind === "users").every(i => i.href === `/search?createdById=${i.id}`)).toBe(true); expect(JSON.stringify(names)).not.toContain("passwordHash"); expect(JSON.stringify(names)).not.toContain("test-only");
  });
});
