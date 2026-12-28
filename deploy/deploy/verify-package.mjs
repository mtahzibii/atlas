import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFile,mkdtemp,writeFile,mkdir,unlink,rmdir} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {verifyStorage} from "./storage-check.mjs";
const root=fileURLToPath(new URL("../",import.meta.url));
const env={...process.env,ATLAS_BIND_IP:"192.168.10.20",ATLAS_HOST:"192.168.10.20",ATLAS_TLS_MODE:"internal",ATLAS_WEB_PASSWORD:"b".repeat(64),POSTGRES_PASSWORD:"a".repeat(64),ATLAS_IMAGE:"hpds-atlas:1.4.0-production.1",ATLAS_DB_VOLUME:"atlas_prod_db_test",ATLAS_STORAGE_VOLUME:"atlas_prod_storage_test",SEED_ADMIN_USERNAME:"admin"};
const result=spawnSync("docker",["compose","--project-name","atlas-validation","--env-file",".env.example","-f","compose.production.yaml","config","--format","json"],{cwd:root,env,encoding:"utf8"});
assert.equal(result.status,0,result.stderr);
const cfg=JSON.parse(result.stdout);
for(const file of ['docker-compose.yaml','docker.yaml','compose.yaml'])assert.equal(await readFile(file,'utf8'),await readFile('compose.production.yaml','utf8'));
assert.ok(cfg.services.proxy.ports.every(p=>p.host_ip===env.ATLAS_BIND_IP));
assert.deepEqual(Object.keys(cfg.services).sort(),["app","postgres","proxy"]);
assert.equal(cfg.services.app.image,env.ATLAS_IMAGE);
assert.equal(cfg.services.app.environment.DATABASE_URL,"postgresql://atlas_web:"+"b".repeat(64)+"@postgres:5432/atlas?schema=public");
assert.equal(cfg.services.app.environment.SEED_DEMO_USERS,"false");
assert.ok(!cfg.services.postgres.ports?.length&&!cfg.services.app.ports?.length);
assert.equal(cfg.networks.backend.internal,true);
assert.equal(cfg.volumes.postgres_data.name,env.ATLAS_DB_VOLUME);
assert.equal(cfg.volumes.storage_data.name,env.ATLAS_STORAGE_VOLUME);
assert.equal(cfg.services.app.depends_on.postgres.condition,"service_healthy");
assert.equal(cfg.services.proxy.depends_on.app.condition,"service_healthy");
assert.ok(cfg.services.app.volumes.some(v=>v.target==="/app/storage"&&v.source==="storage_data"));
assert.equal(cfg.services.proxy.ports.length,2);
assert.ok("frontend" in cfg.services.proxy.networks && !("backend" in cfg.services.proxy.networks));
for(const file of ["Dockerfile.production","deploy/atlasctl","deploy/Caddyfile"]){
  const content=await readFile(path.join(root,file),"utf8");
  assert.ok(!content.includes("\r"),file+" must use LF");
}
const dockerignore=await readFile(path.join(root,".dockerignore"),"utf8");
assert.ok(dockerignore.startsWith("**\n")&&!dockerignore.includes("!storage/")&&!dockerignore.includes("!.env"));
for(const name of ["image-check.mjs","storage-check.mjs","transfer.mjs"]){
  const check=spawnSync(process.execPath,["--check",path.join(root,"deploy",name)],{encoding:"utf8"});
  assert.equal(check.status,0,check.stderr);
  assert.ok(dockerignore.includes("!deploy/"+name));
}
const dir=await mkdtemp(path.join(root,".verify-storage-"));
try {
  const id="00000000-0000-4000-8000-000000000001";
  const data=Buffer.from("atlas migration test");
  const file={id,size:data.length,sha256:createHash("sha256").update(data).digest("hex")};
  await mkdir(path.join(dir,"workflow"));
  await writeFile(path.join(dir,"workflow",id+".bin"),data);
  const fake={query:async sql=>({rows:sql.includes('"WorkflowFile"')?[file]:sql.includes('"DocumentVersion"')?[{...file,id:"00000000-0000-4000-8000-000000000002",storageArea:"WORKFLOW",legacyFileId:id}]:[]})};
  assert.equal(await verifyStorage(fake,dir),2);
  await writeFile(path.join(dir,"workflow",id+".bin"),Buffer.alloc(data.length));
  await assert.rejects(verifyStorage(fake,dir),/failed validation/);
} finally { await unlink(path.join(dir,"workflow","00000000-0000-4000-8000-000000000001.bin")).catch(()=>{}); await rmdir(path.join(dir,"workflow")).catch(()=>{}); await rmdir(dir); }
console.log("Production Compose isolated networks, persistent volumes, image variables, LF files, and attachment integrity checks passed.");
