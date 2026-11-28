import { hash } from "bcryptjs";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import { audit, setAuditActor } from "@/modules/audit/service";
import { requireActor, userSelect, getSecurity } from "@/modules/auth/service";
import { permissionKeys, securitySchema, type Actor, type Permission } from "@/modules/auth/policy";
import { createUserSchema, userSchema, roleSchema, resetPasswordSchema } from "./schemas";
import { transactionLock } from "@/lib/transaction-lock";

// ADM-01: all administrative writes serialize and authorize again inside the tx.
async function mutate<T>(actor:Actor, permission:Permission, operation:(tx:Prisma.TransactionClient)=>Promise<T>) {
  return getDb().$transaction(async tx=>{
    await transactionLock(tx,"atlas:admin-write");
    const user = await tx.user.findUnique({where:{id:actor.id},include:{roles:{include:{role:true}}}});
    if(!user?.active || !user.roles.some(r=>r.role.permissions.includes(permission))) throw new AppError("دسترسی شما تغییر کرده است؛ دوباره وارد شوید.",403);
    await setAuditActor(tx,actor.id);
    const result = await operation(tx);
    if(!await tx.user.count({where:{active:true,roles:{some:{role:{code:"ADMIN"}}}}})) throw new AppError("حداقل یک ادمین فعال باید باقی بماند.");
    return result;
  },{timeout:15000});
}
export async function overview() {
  const actor = await requireActor();
  const can = (key:Permission)=>actor.permissions.includes(key);
  if(!permissionKeys.filter(p=>!["catalog.manage","tested-parts.manage","tested-parts.status","production.manage","production.control","parts.manage","parts.approve","parts.replace","parts.disposition","workflow.execute","workflow.approve","workflow.control","workflow.configure","checklists.configure","documents.manage"].includes(p)).some(can)) throw new AppError("دسترسی مدیریت ندارید.",403);
  const db = getDb();
  return {permissions:actor.permissions,
    users:can("users.manage") ? await db.user.findMany({select:userSelect,orderBy:{createdAt:"desc"}}):[],
    roles:can("roles.manage")||can("users.manage") ? await db.role.findMany({orderBy:{name:"asc"}}):[],
    security:can("settings.manage")?await getSecurity():null,
  };
}
async function validRoles(tx:Prisma.TransactionClient, roleIds:string[]) {
  const unique = [...new Set(roleIds)];
  if(await tx.role.count({where:{id:{in:unique}}}) !== unique.length) throw new AppError("یکی از نقش‌ها معتبر نیست.");
  return unique;
}
export async function saveUser(input:unknown,id?:string) {
  const actor = await requireActor("users.manage");
  if(id) z.string().uuid().parse(id);
  const parsed = id ? userSchema.parse(input) : createUserSchema.parse(input);
  const passwordHash = "password" in parsed && typeof parsed.password === "string" ? await hash(parsed.password,12):undefined;
  return mutate(actor,"users.manage",async tx=>{
    const roleIds = await validRoles(tx,parsed.roleIds);
    const before = id ? await tx.user.findUnique({where:{id},select:userSelect}):undefined;
    if(id && !before) throw new AppError("کاربر پیدا نشد.",404);
    const {roleIds:_,...values} = parsed;
    const data = {username:values.username, displayName:values.displayName,active:values.active};
    const after = id ? await tx.user.update({where:{id},data:{...data,roles:{deleteMany:{},create:roleIds.map(roleId=>({roleId}))}},select:userSelect})
      : await tx.user.create({data:{...data,passwordHash:passwordHash!,createdById:actor.id,roles:{create:roleIds.map(roleId=>({roleId}))}},select:userSelect});
    if(id) {
      await tx.session.updateMany({where:{userId:id,revokedAt:null},data:{revokedAt:new Date()}});
      await audit(tx,actor.id,"SESSIONS_REVOKED","User",id);
    }
    await audit(tx,actor.id,id?"USER_UPDATED":"USER_CREATED","User",after.id,before,after);
    return {id:after.id};
  });
}
export async function resetPassword(id:string,input:unknown) {
  z.string().uuid().parse(id);
  const actor = await requireActor("users.manage");
  const parsed = resetPasswordSchema.parse(input);
  const passwordHash = await hash(parsed.password,12);
  return mutate(actor,"users.manage",async tx=>{
    if(!await tx.user.findUnique({where:{id}})) throw new AppError("کاربر پیدا نشد.",404);
    await transactionLock(tx,`password:${id}`);
    await tx.user.update({where:{id},data:{passwordHash}});
    await tx.session.updateMany({where:{userId:id,revokedAt:null},data:{revokedAt:new Date()}});
    await audit(tx,actor.id,"PASSWORD_RESET","User",id,undefined,{sessionsRevoked:true});
    return {ok:true};
  });
}
export async function saveRole(input:unknown,id?:string) {
  const actor = await requireActor("roles.manage");
  const parsed = roleSchema.parse(input);
  if(id) z.string().uuid().parse(id);
  return mutate(actor,"roles.manage",async tx=>{
    const before = id?await tx.role.findUnique({where:{id}}):undefined;
    if(id && !before) throw new AppError("نقش پیدا نشد.",404);
    if(before && parsed.code !== before.code) throw new AppError("کد نقش پس از ایجاد تغییر نمی‌کند.");
    if(parsed.code === "ADMIN" && (!before || permissionKeys.some(p=>!parsed.permissions.includes(p)))) throw new AppError("مجوزهای نقش ادمین اصلی قابل حذف نیستند.");
    const data = {...parsed,permissions:[...new Set(parsed.permissions)]};
    const after = id?await tx.role.update({where:{id},data}):await tx.role.create({data:{...data,createdById:actor.id}});
    const users = await tx.userRole.findMany({where:{roleId:after.id},select:{userId:true}});
    await tx.session.updateMany({where:{userId:{in:users.map(u=>u.userId)},revokedAt:null},data:{revokedAt:new Date()}});
    await audit(tx,actor.id,id?"ROLE_UPDATED":"ROLE_CREATED","Role",after.id,before,after);
    return {id:after.id};
  });
}
export async function saveSecurity(input:unknown) {
  const actor = await requireActor("settings.manage");
  const parsed = securitySchema.parse(input);
  return mutate(actor,"settings.manage",async tx=>{
    const before = await getSecurity(tx);
    await tx.systemSetting.upsert({where:{key:"security"},create:{key:"security",value:parsed},update:{value:parsed}});
    await audit(tx,actor.id,"SECURITY_UPDATED","SystemSetting","security",before,parsed);
    return {ok:true};
  });
}
export async function listAudit(query:unknown) {
  await requireActor("audit.read");
  const {q,page} = z.object({q:z.string().max(150).default(""),page:z.coerce.number().int().min(1).max(10000).default(1)}).parse(query);
  const where:Prisma.AuditEventWhereInput = q?{OR:[{action:{contains:q,mode:"insensitive"}},{entity:{contains:q,mode:"insensitive"}},{entityId:{contains:q}},{actor:{displayName:{contains:q}}},{actor:{username:{contains:q}}}]}:{};
  const [items,total] = await Promise.all([getDb().auditEvent.findMany({where,orderBy:[{createdAt:"desc"},{id:"desc"}],take:30,skip:(page-1)*30,include:{actor:{select:{username:true,displayName:true}}}}),getDb().auditEvent.count({where})]);
  return {items,total,page};
}
