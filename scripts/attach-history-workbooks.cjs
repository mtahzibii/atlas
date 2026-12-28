require("dotenv/config");
const fs = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");
const execFile = promisify(require("node:child_process").execFile);
const { createHash, randomUUID } = require("node:crypto");
const { Client } = require("pg");

const title = "لیست قطعات سامانه";
const root = path.resolve(process.argv[2]);
const storage = path.resolve("storage/workflow");
const db = new Client({ connectionString: process.env.DATABASE_URL });
async function workbook(source) {
  const [relative, member] = source.split(/\.rar!/i);
  const filename = path.resolve(root, member ? relative + ".rar" : relative);
  if (!filename.startsWith(root + path.sep)) throw Error("Source outside archive");
  const name = member || path.basename(filename);
  if (path.basename(name) !== name || !/\.xlsx$/i.test(name)) throw Error("Unexpected workbook name");
  const bytes = member ? (await execFile(process.env.UNRAR_PATH || "C:/Program Files/WinRAR/UnRAR.exe",
    ["p", "-inul", "-p-", filename, member], { encoding: "buffer", maxBuffer: 100 * 1024 * 1024 })).stdout : await fs.readFile(filename);
  if (bytes.readUInt32LE(0) !== 0x04034b50) throw Error("Invalid workbook signature");
  return { bytes, name };
}
async function main() {
  await db.connect();
  await fs.mkdir(storage, { recursive: true });
  const { rows } = await db.query(`SELECT s.id, s.attempt, u."createdById", u.identifier,
    u."productSnapshot"->>'source' AS source FROM "WorkflowStep" s
    JOIN "WorkflowRun" r ON r.id=s."runId" JOIN "ProductionUnit" u ON u.id=r."unitId"
    WHERE r.cycle=1 AND s.key='PARTS' AND s."completionMode"='HISTORICAL'
    AND u."deletedAt" IS NULL AND u."productSnapshot" @> '{"legacy":true}'
    AND NOT EXISTS (SELECT 1 FROM "WorkflowRun" newer WHERE newer."unitId"=u.id AND newer.cycle>1)`);
  let inserted=0, existing=0, failed=0;
  for (const step of rows) {
    let written;
    try {
      await db.query("BEGIN");
      await db.query('SELECT id FROM "WorkflowStep" WHERE id=$1 FOR UPDATE', [step.id]);
      const current = await db.query('SELECT id,sha256 FROM "WorkflowFile" WHERE "stepId"=$1 AND attempt=$2 AND title=$3 ORDER BY "createdAt" DESC LIMIT 1', [step.id,step.attempt,title]);
      if (current.rowCount) {
        const file = current.rows[0];
        const hash = createHash("sha256").update(await fs.readFile(path.join(storage,file.id+".bin"))).digest("hex");
        if (hash !== file.sha256) throw Error("Stored file checksum mismatch");
        await db.query("COMMIT");
        existing++;
        continue;
      }
      const { name, bytes } = await workbook(step.source);
      const id = randomUUID(), hash = createHash("sha256").update(bytes).digest("hex");
      const target = path.join(storage,id+".bin");
      await fs.writeFile(target,bytes,{flag:"wx"});
      written = target;
      await db.query(`INSERT INTO "WorkflowFile" (id,"stepId",attempt,title,name,size,"mimeType",sha256,"createdById",description)
        VALUES ($1,$2,$3,$4,$5,$6,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',$7,$8,'فایل اصلی بایگانی تولید')`,
        [id,step.id,step.attempt,title,name,bytes.length,hash,step.createdById]);
      await db.query("COMMIT");
      inserted++;
    } catch (error) {
      await db.query("ROLLBACK");
      if (written) await fs.unlink(written);
      console.error(step.identifier, error.message);
      failed++;
    }
  }
  console.log({ eligible:rows.length, inserted, existing, failed });
  if (failed) process.exitCode=1;
}
main().catch(error=>{ console.error(error.message);process.exitCode=1; }).finally(()=>db.end());
