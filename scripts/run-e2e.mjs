import "dotenv/config";
import fs from "node:fs";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import path from "node:path";
import pg from "pg";
// Never reset or write test fixtures into the application's production database.
const require = createRequire(import.meta.url);
const applicationUrl = new URL(process.env.DATABASE_URL??"");
fs.mkdirSync(".cache",{recursive:true});
const cachePath = ".cache/e2e-database.json";
const cache = fs.existsSync(cachePath)?JSON.parse(fs.readFileSync(cachePath,"utf8")):{name:`atlas_e2e_${crypto.randomBytes(6).toString("hex")}`,password:`Test!${crypto.randomBytes(16).toString("hex")}`};
if(!/^atlas_e2e_[a-f0-9]{12}$/.test(cache.name)) throw new Error("Invalid isolated test database name.");
const testUrl = new URL(applicationUrl);testUrl.pathname=`/${cache.name}`;
const connection = new pg.Client({connectionString:applicationUrl.toString(),connectionTimeoutMillis:5000});
try {
  await connection.connect();
  const existing = await connection.query("SELECT 1 FROM pg_database WHERE datname = $1",[cache.name]);
  if(!existing.rowCount) await connection.query(`CREATE DATABASE "${cache.name}"`);
  fs.writeFileSync(cachePath,JSON.stringify(cache),{mode:0o600});
} catch(error) {
  console.error("Cannot prepare isolated e2e database. Check PostgreSQL access from this terminal:",error.code??error.message);
  process.exitCode=1;
} finally { await connection.end(); }
if(!process.exitCode) {
  const env = {...process.env,DATABASE_URL:testUrl.toString(),SEED_ADMIN_USERNAME:"e2e_admin",SEED_ADMIN_PASSWORD:cache.password,SEED_DEMO_USERS:"true",SEED_DEMO_PASSWORD:cache.password,ATLAS_E2E:"1"};
  const entries = [
    [path.join(path.dirname(require.resolve("prisma/package.json")),"build/index.js"),["migrate","deploy"]],
    [path.join(path.dirname(require.resolve("tsx/package.json")),"dist/cli.mjs"),["prisma/seed.ts"]],
    [path.join(path.dirname(require.resolve("playwright/package.json")),"cli.js"),["test",...process.argv.slice(2)]],
  ];
  for(const [cli,args] of entries) {
    const result = spawnSync(process.execPath,[cli,...args],{env,stdio:"inherit"});
    if(result.error || result.status!==0) {if(result.error)console.error(result.error.message);process.exitCode=result.status??1;break;}
  }
}
