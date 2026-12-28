import { accountAccess, principalName } from "@/modules/auth/access";
import { hash } from "bcryptjs";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import { audit, setAuditActor } from "@/modules/audit/service";
import { digest, requireActor, userSelect, getSecurity } from "@/modules/auth/service";
import { isSystemPermission, securitySchema, type Actor, type Permission } from "@/modules/auth/policy";
import { createUserSchema, userSchema, roleSchema, resetPasswordSchema } from "./schemas";
import { transactionLock } from "@/lib/transaction-lock";

// ADM-01: all administrative writes serialize and authorize again inside the tx.
async function mutate<T>(actor:Actor, permission:Permission, operation:(tx:Prisma.TransactionClient)=>Promise<T>) {
  return getDb().$transaction(async tx=>{
    await transactionLock(tx,"atlas:admin-write");
    const user = await tx.user.findUnique({where:{id:actor.id},include:{roles:{include:{role:true}}}});
    if(!user?.active || !accountAccess(user).permissions.includes(permission)) throw new AppError("دسترسی شما تغییر کرده است؛ دوباره وارد شوید.",403);
    await setAuditActor(tx,actor.id);
    const result = await operation(tx);
    if(!await tx.user.count({where:{username:principalName(),active:true,roles:{some:{role:{code:"ADMIN"}}}}})) throw new AppError("حداقل یک ادمین فعال باید باقی بماند.");
    return result;
  },{timeout:15000});
}
export async function overview() {
  const actor = await requireActor("users.manage");
  const db = getDb();
  return {principalId:actor.id,permissions:actor.permissions,
    users:await db.user.findMany({select:userSelect,orderBy:{createdAt:"desc"}}),
    roles:await db.role.findMany({orderBy:{name:"asc"}}),
    security:await getSecurity(),
  };
}
async function validRoles(tx:Prisma.TransactionClient, roleIds:string[]) {
  const unique = [...new Set(roleIds)];
  if(await tx.role.count({where:{id:{in:unique},code:{not:"ADMIN"}}}) !== unique.length) throw new AppError("یکی از نقش‌ها معتبر نیست.");
  return unique;
}
export async function saveUser(input:unknown,id?:string) {
  const actor = await requireActor("users.manage");
  if(id) z.string().uuid().parse(id);
  const parsed = id ? userSchema.parse(input) : createUserSchema.parse(input);
  const passwordHash = "password" in parsed && typeof parsed.password === "string" ? await hash(parsed.password,12):undefined;
  return mutate(actor,"users.manage",async tx=>{
    if(id===actor.id || parsed.username===principalName()) throw new AppError("حساب مدیر اصلی محافظت شده است. رمز خود را از بخش تغییر رمز عوض کنید.");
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
  if(id===actor.id) throw new AppError("برای تغییر رمز خود از بخش تغییر رمز استفاده کنید.");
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
    if(["ADMIN","SUPERADMIN","SUPER_ADMIN"].includes(parsed.code) || parsed.permissions.some(isSystemPermission)) throw new AppError("نقش و مجوزهای مدیر اصلی قابل واگذاری نیستند.",403);
    const data = {...parsed,hiddenMenus:parsed.hiddenMenus?.filter(path=>path!=="/admin"),permissions:[...new Set(parsed.permissions)]};
    const after = id?await tx.role.update({where:{id},data}):await tx.role.create({data:{...data,createdById:actor.id}});
    if (before && (before.permissions.length !== after.permissions.length || before.permissions.some(p => !after.permissions.includes(p)))) {
      const users = await tx.userRole.findMany({where:{roleId:after.id},select:{userId:true}});
      await tx.session.updateMany({where:{userId:{in:users.map(u=>u.userId)},revokedAt:null},data:{revokedAt:new Date()}});
    }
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

export async function accessStatus() {
  const actor = await requireActor("settings.manage");
  const db = getDb();
  const {idleMinutes} = await getSecurity();
  const now = new Date();
  const [sessions,locks] = await Promise.all([
    db.session.findMany({
      where:{revokedAt:null,expiresAt:{gt:now},lastSeenAt:{gt:new Date(+now-idleMinutes*60000)},user:{active:true}},
      select:{id:true,lastSeenAt:true,user:{select:{displayName:true,username:true}}},
      orderBy:{lastSeenAt:"desc"},
    }),
    db.authThrottle.findMany({where:{lockedUntil:{gt:now}},select:{key:true,lockedUntil:true}}),
  ]);
  const locked = new Map(locks.map(lock=>[lock.key,lock.lockedUntil]));
  const users = locks.length ? await db.user.findMany({where:{active:true},select:{id:true,username:true,displayName:true}}) : [];
  return {
    sessions:sessions.map(s=>({...s,current:s.id===actor.sessionId})),
    locked:users.filter(u=>locked.has(digest(u.username))).map(u=>({...u,until:locked.get(digest(u.username))})),
  };
}

export async function manageAccess(input:unknown) {
  const actor = await requireActor("settings.manage");
  const data = z.discriminatedUnion("action",[
    z.object({action:z.literal("unlock"),userId:z.string().uuid()}),
    z.object({action:z.literal("revoke"),sessionId:z.string().uuid()}),
    z.object({action:z.literal("revokeOthers")}),
  ]).parse(input);
  return mutate(actor,"settings.manage",async tx=>{
    if(data.action==="unlock"){
      const user = await tx.user.findUniqueOrThrow({where:{id:data.userId}});
      const key = digest(user.username);
      await transactionLock(tx,`login:${key}`);
      const result = await tx.authThrottle.updateMany({where:{key,lockedUntil:{gt:new Date()}},data:{failures:0,lockedUntil:null}});
      if(!result.count) throw new AppError("حساب دیگر قفل نیست.",409);
      await audit(tx,actor.id,"ACCOUNT_UNLOCKED","User",user.id);
      return {count:result.count};
    }
    if(data.action==="revoke" && data.sessionId===actor.sessionId) throw new AppError("برای بستن نشست فعلی از گزینه خروج استفاده کنید.");
    const now = new Date();
    const result = await tx.session.updateMany({
      where:{id:data.action==="revoke"?data.sessionId:{not:actor.sessionId},revokedAt:null,expiresAt:{gt:now}},
      data:{revokedAt:now},
    });
    await audit(tx,actor.id,"SESSIONS_REVOKED","Session",data.action==="revoke"?data.sessionId:"others",undefined,{count:result.count});
    return {count:result.count};
  });
}
