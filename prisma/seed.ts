import { purposeDefaults, identifierDefaults } from "../src/modules/production/policy";
import { getDb } from "../src/lib/db";
import { hash } from "bcryptjs";
import { passwordSchema, permissionKeys, securityDefaults, usernameSchema } from "../src/modules/auth/policy";
import { audit } from "../src/modules/audit/service";
import { transactionLock } from "../src/lib/transaction-lock";
import { loadReferenceCatalog } from "../src/modules/catalog/reference-data";
import { applyCatalogImport } from "../src/modules/catalog/import-service";
// AUTH-01/03, ADM-01, AUD-01: idempotent bootstrap, no password resets.
const db = getDb();
try {
  const username = usernameSchema.parse(process.env.SEED_ADMIN_USERNAME??"admin");
  const adminHash = await hash(passwordSchema.parse(process.env.SEED_ADMIN_PASSWORD),12);
  const demo = process.env.SEED_DEMO_USERS === "true";
  const demoHash = demo?await hash(passwordSchema.parse(process.env.SEED_DEMO_PASSWORD),12):"";
  await db.$transaction(async tx=>{
    await transactionLock(tx,"atlas:admin-write");
    const roles = [
      {code:"ADMIN",name:"ادمین سامانه",permissions:[...permissionKeys]},
      {code:"MANAGER",name:"مدیر تولید",permissions:["checklists.reorder","catalog.manage","tested-parts.manage","tested-parts.status","production.manage","production.control","parts.manage","parts.approve","parts.replace","parts.disposition","workflow.execute","workflow.approve","workflow.control","documents.manage"]},
      {code:"PRODUCTION",name:"کارشناس تولید",permissions:["production.manage","parts.manage","parts.replace","workflow.execute","workflow.approve"]},
      {code:"HARDWARE",name:"کارشناس سخت‌افزار",permissions:["tested-parts.manage","tested-parts.status","parts.manage","parts.replace","parts.disposition","workflow.execute","workflow.approve"]},
      {code:"SOFTWARE",name:"کارشناس تست نرم‌افزار",permissions:["workflow.execute","workflow.approve"]},
      {code:"SUPPORT",name:"پشتیبانی فنی",permissions:["parts.replace","workflow.execute"]},
      {code:"WAREHOUSE",name:"انباردار",permissions:["production.delivery","tested-parts.manage","tested-parts.status","parts.disposition"]},
    ];
    for(const role of roles) {
      if(!await tx.role.findUnique({where:{code:role.code}})) {
        const created = await tx.role.create({data:role});
        await audit(tx,null,"SEED_CREATED","Role",created.id,undefined,created);
      }
    }
    await tx.productionPurpose.createMany({ data: purposeDefaults, skipDuplicates: true });
    const defaults = {unitIdentifiers:identifierDefaults,app:{name:"HPDS Atlas",timezone:"Asia/Tehran",milestone:"M8"},security:securityDefaults};
    for(const [key,value] of Object.entries(defaults)) {
      const before = await tx.systemSetting.findUnique({where:{key}});
      if(!before || key === "app" && JSON.stringify(before.value)!==JSON.stringify(value)) {
        await tx.systemSetting.upsert({where:{key},create:{key,value},update:{value}});
        await audit(tx,null,"SEED_CREATED","SystemSetting",key,before?.value,value);
      }
    }
    const users = [{username,displayName:"مدیر سامانه",codes:["ADMIN"],passwordHash:adminHash},...(demo?[
      {username:"manager",displayName:"مدیر تولید نمونه",codes:["MANAGER"],passwordHash:demoHash},
      {username:"technician",displayName:"کارشناس تولید نمونه",codes:["PRODUCTION","HARDWARE"],passwordHash:demoHash},
      {username:"hardware",displayName:"کارشناس سخت‌افزار نمونه",codes:["HARDWARE"],passwordHash:demoHash},
      {username:"software",displayName:"کارشناس نرم‌افزار نمونه",codes:["SOFTWARE"],passwordHash:demoHash},
      {username:"support",displayName:"پشتیبانی نمونه",codes:["SUPPORT"],passwordHash:demoHash},
      {username:"warehouse",displayName:"انباردار نمونه",codes:["WAREHOUSE"],passwordHash:demoHash},
    ]:[])];
    for(const user of users) {
      if(await tx.user.findUnique({where:{username:user.username}})) continue;
      const roles = await tx.role.findMany({where:{code:{in:user.codes}}});
      const created = await tx.user.create({data:{username:user.username,displayName:user.displayName,passwordHash:user.passwordHash,roles:{create:roles.map(r=>({roleId:r.id}))}}});
      await audit(tx,null,"SEED_CREATED","User",created.id,undefined,{username:created.username,displayName:created.displayName,roles:user.codes});
    }
  },{timeout:20000});
  const reference = await loadReferenceCatalog();
  const catalog = await db.$transaction(async tx => {
    await transactionLock(tx, "atlas:admin-write");
    return applyCatalogImport(tx, null, reference.plan, true);
  }, { timeout: 120000 });
  console.log(`Reference catalog: ${reference.plan.products.length} models, ${reference.omitted.length} incomplete rows omitted. ${catalog.alreadyImported ? "Already loaded; existing data preserved." : "Available source rows loaded; existing lists preserved."}`);
  await db.$transaction(async tx => {
    await transactionLock(tx,"atlas:admin-write");
    const boards = await tx.partModel.findMany({where:{OR:[{name:{contains:"X10DRL-I",mode:"insensitive"}},{partNumber:{contains:"X10DRL-I",mode:"insensitive"}}]}});
    for (const board of boards) if (!await tx.checklistReference.count({where:{partModelId:board.id}})) await tx.checklistReference.create({data:{partModelId:board.id,version:1,values:[{key:"BIOS",label:"BIOS مرجع فرم شرکت",value:"3.4"}],reason:"مقدار ذکرشده در فرم مرجع نصب سخت‌افزار برای مدل X10DRL-I؛ بدون ادعای جدیدترین نسخه روز"}});
  });
  console.log("M8 seed completed. Existing users and passwords were preserved. Run npm run demo:credentials locally to see initial credentials.");
} finally { await db.$disconnect(); }
