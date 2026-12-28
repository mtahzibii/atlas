import {expect,test,type APIRequestContext} from "@playwright/test";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { getDb } from "../../src/lib/db";
import { transactionLock } from "../../src/lib/transaction-lock";
test("AUTH-01/04: private pages redirect and anonymous mutations are rejected",async({page,request},testInfo)=>{
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading",{name:"ورود به فضای کاری"})).toBeVisible();
  await expect(page.getByLabel("نام کاربری",{exact:true})).toBeVisible();
  await page.screenshot({path:testInfo.outputPath("login.png"),fullPage:true});
  expect((await request.post("/api/admin/users",{data:{}})).status()).toBe(401);
  expect((await request.get("/api/admin/audit")).status()).toBe(401);
  for (const path of ["/documents", "/search"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
  for (const path of ["/api/documents", "/api/documents/options", "/api/search?q=admin", "/api/search/units", "/api/search/units/export"]) {
    expect((await request.get(path)).status(), path).toBe(401);
  }
  expect((await request.post("/api/documents", { data: "anonymous file", headers: { "content-type": "application/octet-stream" } })).status()).toBe(401);
  expect((await request.post("/api/auth/login",{data:{username:"admin",password:"x"},headers:{origin:"https://untrusted.invalid"}})).status()).toBe(403);
});
async function login(request:APIRequestContext,username=process.env.SEED_ADMIN_USERNAME!,password=process.env.SEED_ADMIN_PASSWORD!) {
  const response = await request.post("/api/auth/login",{data:{username,password}});
  expect(response.status(),await response.text()).toBe(200);
  return response;
}
test("@db AUTH-04: navigation shows only permitted workspace sections", async ({page}) => {
  await login(page.request, "software", process.env.SEED_DEMO_PASSWORD!);
  await page.goto("/");
  const menuToggle = page.getByRole("button", {name: "باز کردن منو"});
  if (await menuToggle.isVisible()) await menuToggle.click();
  const nav = page.getByRole("navigation", {name: "بخش‌های سامانه"});
  await expect(nav.getByRole("link", {name: "دستگاه‌ها", exact: true})).toBeVisible();
  await expect(nav.locator('a[href="/admin"], a[href="/workflow-settings"]')).toHaveCount(0);
  if (await page.getByRole("button", {name: "بستن منو"}).isVisible()) {
    await page.getByRole("button", {name: "بستن منو"}).click();
  }
  await page.locator('button[aria-controls="workspace-search"]').click();
  const search = page.getByRole("dialog", {name: "رفتن به بخش‌ها"});
  await expect(search.getByRole("link", {name: "دستگاه‌ها", exact: true})).toBeVisible();
  await expect(search.locator('a[href="/admin"], a[href="/workflow-settings"]')).toHaveCount(0);
  await page.goto("/admin");
  await expect(page.getByRole("heading", {name: "دسترسی مدیریت ندارید"})).toBeVisible();
  expect((await page.request.get("/api/admin/audit")).status()).toBe(403);

  await login(page.request);
  await page.goto("/");
  if (await menuToggle.isVisible()) await menuToggle.click();
  await expect(nav.getByRole("link", {name: "مدیریت", exact: true})).toBeVisible();
  await expect(nav.getByRole("link", {name: "تنظیمات مراحل", exact: true})).toBeVisible();
});

test("@db AUTH-05/ADM-01: advisory lock excludes concurrent writers and releases at transaction end",async()=>{
  const connection=new pg.Client({connectionString:process.env.DATABASE_URL});
  await connection.connect();
  const key=`regression:${randomUUID()}`;
  const db=getDb();
  try {
    await db.$transaction(async tx=>{
      await transactionLock(tx,key);
      const result=await connection.query('SELECT pg_try_advisory_xact_lock(hashtext($1)) AS acquired',[key]);
      expect(result.rows[0].acquired).toBe(false);
    });
    const result=await connection.query('SELECT pg_try_advisory_xact_lock(hashtext($1)) AS acquired',[key]);
    expect(result.rows[0].acquired).toBe(true);
  } finally {await connection.end();await db.$disconnect();}
});
test("@db AUTH/ADM/AUD: create, edit roles, deactivate, reset, lockout and immutable audit",async({playwright,baseURL})=>{
  test.setTimeout(120000);
  const admin = await playwright.request.newContext({baseURL});
  const member = await playwright.request.newContext({baseURL});
  const anonymous = await playwright.request.newContext({baseURL});
  const username = `qa_${randomUUID().slice(0,8)}`;
  const password = process.env.SEED_DEMO_PASSWORD!;
  try {
    const authResponse = await login(admin);
    const cookie = authResponse.headers()["set-cookie"];
    expect(cookie).toContain("HttpOnly");expect(cookie).toContain("SameSite=lax");
    const data = await (await admin.get("/api/admin/overview")).json();
    const roleIds = data.roles.filter((r:{code:string})=>["PRODUCTION","HARDWARE"].includes(r.code)).map((r:{id:string})=>r.id);
    const customRole = {code:`QA_${randomUUID().replaceAll("-","").slice(0,16).toUpperCase()}`,name:"نقش آزمون",permissions:[] as string[]};
    const roleResponse = await admin.post("/api/admin/roles",{data:customRole});
    expect(roleResponse.status()).toBe(201);
    const roleId=(await roleResponse.json()).id;
    roleIds.push(roleId);
    const created = await admin.post("/api/admin/users",{data:{username,displayName:"کاربر آزمون",password,active:true,roleIds}});
    expect(created.status(),await created.text()).toBe(201);
    const {id} = await created.json();
    await login(member,username,password);
    const me = await (await member.get("/api/auth/me")).json();
    expect(me.roleCodes).toEqual(expect.arrayContaining(["PRODUCTION","HARDWARE"]));
    expect((await member.get("/api/admin/overview")).status()).toBe(403);
    expect((await member.post("/api/admin/users",{data:{}})).status()).toBe(403);
    expect((await admin.patch(`/api/admin/roles/${roleId}`,{data:{...customRole,permissions:["audit.read"]}})).status()).toBe(403);
    expect((await admin.patch(`/api/admin/roles/${roleId}`,{data:{...customRole,permissions:["catalog.manage"]}})).status()).toBe(200);
    expect((await member.get("/api/auth/me")).status()).toBe(401);
    await login(member,username,password);
    expect((await member.get("/api/admin/audit")).status()).toBe(403);
    expect((await (await member.get("/api/auth/me")).json()).permissions).toContain("catalog.manage");
    expect((await member.post("/api/admin/users",{data:{}})).status()).toBe(403);
    expect((await admin.patch(`/api/admin/roles/${roleId}`,{data:customRole})).status()).toBe(200);
    await login(member,username,password);
    expect((await admin.post("/api/admin/users",{data:{username,displayName:"تکراری",password,active:true,roleIds}})).status()).toBe(409);
    const disabled = await admin.patch(`/api/admin/users/${id}`,{data:{username,displayName:"کاربر آزمون ویرایش",active:false,roleIds}});
    expect(disabled.status()).toBe(200);
    expect((await member.get("/api/auth/me")).status()).toBe(401);
    expect((await anonymous.post("/api/auth/login",{data:{username,password}})).status()).toBe(401);
    expect((await admin.patch(`/api/admin/users/${id}`,{data:{username,displayName:"کاربر آزمون ویرایش",active:true,roleIds}})).status()).toBe(200);
    await login(member,username,password);
    const newPassword=`${password}x`;
    expect((await admin.post(`/api/admin/users/${id}/password`,{data:{password:newPassword}})).status()).toBe(200);
    expect((await member.get("/api/auth/me")).status()).toBe(401);
    await login(member,username,newPassword);
    expect((await member.post("/api/auth/password",{data:{currentPassword:newPassword,newPassword:password}})).status()).toBe(200);
    expect((await member.get("/api/auth/me")).status()).toBe(401);
    for(let i=0;i<5;i++) expect((await anonymous.post("/api/auth/login",{data:{username,password:"wrong-password"}})).status()).toBe(401);
    expect((await anonymous.post("/api/auth/login",{data:{username,password}})).status()).toBe(401);
    const locks = (await (await admin.get("/api/admin/access")).json()).locked;
    expect(locks.some((u:{id:string})=>u.id===id)).toBe(true);
    expect((await admin.post("/api/admin/access",{data:{action:"unlock",userId:id}})).status()).toBe(200);
    await login(member,username,password);
    const history = await (await admin.get(`/api/admin/audit?q=${id}`)).json();
    expect(history.items.some((e:{action:string})=>e.action==="USER_CREATED")).toBe(true);
    const serialized=JSON.stringify(history);expect(serialized).not.toContain(password);expect(serialized).not.toContain("passwordHash");
    const current = data.users.find((u:{username:string})=>u.username===process.env.SEED_ADMIN_USERNAME);
    const lastAdmin = await admin.patch(`/api/admin/users/${current.id}`,{data:{username:current.username,displayName:current.displayName,active:false,roleIds:current.roles.map((r:{role:{id:string}})=>r.role.id)}});
    expect(lastAdmin.status()).toBe(400);
    expect((await admin.get("/api/auth/me")).status()).toBe(200);
    // A direct SQL mutation also fails; transactions are rolled back by PostgreSQL.
    const db=new pg.Client({connectionString:process.env.DATABASE_URL});await db.connect();
    try {
      for(const sql of ["UPDATE \"AuditEvent\" SET action = 'TAMPER'", "DELETE FROM \"AuditEvent\"", "TRUNCATE \"AuditEvent\""]) await expect(db.query(sql)).rejects.toThrow(/immutable/);
      const hashes=await db.query('SELECT "passwordHash" FROM "User" WHERE id=$1',[id]);expect(hashes.rows[0].passwordHash).toMatch(/^\$2[aby]\$/);
    } finally {await db.end();}
  } finally {await admin.dispose();await member.dispose();await anonymous.dispose();}
});
test("@db AUTH-05: inactivity and absolute expiry revoke access",async({request})=>{
  await login(request);
  const originalSecurity=(await (await request.get("/api/admin/overview")).json()).security;
  expect((await request.patch("/api/admin/security",{data:{idleMinutes:0,maxFailures:1,lockMinutes:0}})).status()).toBe(400);
  expect((await request.patch("/api/admin/security",{data:{...originalSecurity,idleMinutes:5}})).status()).toBe(200);
  const me=await (await request.get("/api/auth/me")).json();
  const db=new pg.Client({connectionString:process.env.DATABASE_URL});await db.connect();
  try {
    await db.query('UPDATE "Session" SET "lastSeenAt" = NOW() - INTERVAL \'6 minutes\' WHERE id=$1',[me.sessionId]);
    expect((await request.get("/api/auth/me")).status()).toBe(401);
    await login(request);
    const second=await (await request.get("/api/auth/me")).json();
    await db.query('UPDATE "Session" SET "expiresAt" = NOW() - INTERVAL \'1 minute\' WHERE id=$1',[second.sessionId]);
    expect((await request.get("/api/auth/me")).status()).toBe(401);
  } finally {await db.end();await login(request);expect((await request.patch("/api/admin/security",{data:originalSecurity})).status()).toBe(200);}
});

test("@db Only the principal manages authority and sessions",async({page,request})=>{
  await login(page.request);
  await login(request,"manager",process.env.SEED_DEMO_PASSWORD!);
  const admin = page.request;
  const data = await (await admin.get("/api/admin/overview")).json();
  const role = data.roles.find((r:{code:string})=>r.code==="ADMIN");
  const manager = data.users.find((u:{username:string})=>u.username==="manager");
  expect((await request.get("/api/admin/access")).status()).toBe(403);
  expect((await request.post("/api/admin/access",{data:{action:"revokeOthers"}})).status()).toBe(403);
  expect((await admin.patch("/api/admin/users/"+manager.id,{data:{...manager,roleIds:[role.id]}})).status()).toBe(400);
  expect((await admin.patch("/api/admin/roles/"+role.id,{data:role})).status()).toBe(403);
  await page.goto("/admin");
  await page.getByRole("button",{name:"تنظیمات امنیت",exact:true}).click();
  await expect(page.getByText("نشست فعلی شما")).toBeVisible();
  const sessions = (await (await admin.get("/api/admin/access")).json()).sessions;
  const own = sessions.find((s:{current:boolean})=>s.current);
  expect((await admin.post("/api/admin/access",{data:{action:"revoke",sessionId:own.id}})).status()).toBe(400);
  const member = (await (await request.get("/api/auth/me")).json());
  expect(member.permissions).toContain("production.control");
  expect(member.permissions).not.toContain("users.manage");
  expect((await admin.post("/api/admin/access",{data:{action:"revoke",sessionId:member.sessionId}})).status()).toBe(200);
  expect((await request.get("/api/auth/me")).status()).toBe(401);
  expect((await admin.get("/api/auth/me")).status()).toBe(200);
});
