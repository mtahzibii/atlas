import pg from "pg";
import {verifyStorage} from "./storage-check.mjs";
import {chromium} from "playwright-core";
import {access} from "node:fs/promises";
import {constants} from "node:fs";
const client=new pg.Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:5000});
try {
  await client.connect();
  const result=await client.query('SELECT COUNT(*)::int AS count FROM "User" u JOIN "UserRole" ur ON u.id=ur."userId" JOIN "Role" r ON r.id=ur."roleId" WHERE u.active=true AND u.username=$1 AND r.code=\'ADMIN\'',[process.env.SEED_ADMIN_USERNAME??"admin"]);
  if(result.rows[0].count!==1)throw Error("Configured principal user is missing or inactive. Verify SEED_ADMIN_USERNAME.");
  await verifyStorage(client);
} finally { await client.end(); }
for (const part of ["storage","public/brand/hpds-logo.jpg","resources/catalog/products.xlsx","node_modules/@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2"])await access(part,constants.R_OK);
await access("storage",constants.W_OK);
const browser=await chromium.launch({headless:true,timeout:20000});
try {
  const page=await browser.newPage();
  await page.setContent("<h1>Atlas PDF smoke test</h1>");
  const pdf=await page.pdf({format:"A4"});
  if(pdf.subarray(0,5).toString()!=="%PDF-")throw Error("PDF smoke test failed");
} finally { await browser.close(); }
console.log("Database, principal, storage, assets and PDF browser ready.");
