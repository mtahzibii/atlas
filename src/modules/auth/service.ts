import { accountAccess } from "./access";
import { cache } from "react";
import { randomBytes, createHash } from "node:crypto";
import { compare, hash } from "bcryptjs";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import { audit, setAuditActor } from "@/modules/audit/service";
import { loginSchema, passwordSchema, securityDefaults, securitySchema, sessionIsValid, type Actor, type Permission } from "./policy";
import type { Prisma } from "@/generated/prisma/client";
import { transactionLock } from "@/lib/transaction-lock";

export const COOKIE_NAME = "atlas_session";
const dummyHash = hash("atlas-dummy-password-for-timing", 12);
export function digest(value: string) { return createHash("sha256").update(value).digest("hex"); }
export const userSelect = { id:true, username:true, displayName:true, active:true, createdAt:true, updatedAt:true, roles:{ include:{role:true} } } satisfies Prisma.UserSelect;
export async function getSecurity(tx: Prisma.TransactionClient = getDb()) {
  const setting = await tx.systemSetting.findUnique({where:{key:"security"}});
  const parsed = securitySchema.safeParse(setting?.value);
  return parsed.success ? parsed.data : securityDefaults;
}
export async function authenticate(input: unknown) {
  const data = loginSchema.parse(input);
  const token = randomBytes(32).toString("hex");
  const now = new Date();
  // AUTH-05: serializes failures and successful logins for each normalized name.
  const result = await getDb().$transaction(async tx => {
    const key = digest(data.username);
    await transactionLock(tx,`login:${key}`);
    const security = await getSecurity(tx);
    const throttle = await tx.authThrottle.findUnique({where:{key}});
    if(throttle?.lockedUntil && throttle.lockedUntil > now) {
      await audit(tx,null,"LOGIN_BLOCKED","Authentication",key);
      return {ok:false as const};
    }
    let user = await tx.user.findUnique({where:{username:data.username}});
    if(user) {
      await transactionLock(tx,`password:${user.id}`);
      user = await tx.user.findUnique({where:{username:data.username}});
    }
    const matches = await compare(data.password, user?.passwordHash ?? await dummyHash);
    if(!user?.active || !matches) {
      const failures = (throttle?.lockedUntil && throttle.lockedUntil <= now ? 0 : throttle?.failures ?? 0) + 1;
      const lockedUntil = failures >= security.maxFailures ? new Date(now.getTime()+security.lockMinutes*60000) : null;
      await tx.authThrottle.upsert({where:{key}, create:{key,failures,lockedUntil}, update:{failures,lockedUntil}});
      await audit(tx,null,"LOGIN_FAILED","Authentication",key,undefined,{username:data.username,failures,lockedUntil});
      return {ok:false as const};
    }
    await setAuditActor(tx,user.id);
    await tx.authThrottle.upsert({where:{key},create:{key},update:{failures:0,lockedUntil:null}});
    const session = await tx.session.create({data:{tokenHash:digest(token),userId:user.id,expiresAt:new Date(now.getTime()+24*60*60000)}});
    await audit(tx,user.id,"LOGIN_SUCCEEDED","Session",session.id,undefined,{createdAt:session.createdAt,expiresAt:session.expiresAt});
    return {ok:true as const};
  },{timeout:15000});
  if(!result.ok) throw new AppError("ورود ناموفق بود؛ اطلاعات را بررسی کنید یا پس از چند دقیقه دوباره تلاش کنید.",401);
  return token;
}

// AUTH-04: always re-read active status and permissions, not a stale cookie claim.
export const currentActor = cache(async function currentActor(): Promise<(Actor & { visibleMenus: string[] }) | null> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if(!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const db = getDb();
  const [session, security] = await Promise.all([
    db.session.findUnique({
      where: { tokenHash: digest(token) },
      select: {
        id: true, revokedAt: true, expiresAt: true, lastSeenAt: true,
        user: { select: {
          id: true, active: true, username: true, displayName: true,
          roles: { select: { role: true } },
        } },
      },
    }),
    getSecurity(db),
  ]);
  if(!session || !sessionIsValid(session,security.idleMinutes)) return null;
  const user = session.user;
  return {id:user.id,username:user.username,displayName:user.displayName,sessionId:session.id,
    ...accountAccess(user)};
});
export async function requireActor(permission?: Permission) {
  const actor = await currentActor();
  if(!actor) throw new AppError("نشست پایان یافته است؛ دوباره وارد شوید.",401);
  if(permission && !actor.permissions.includes(permission)) throw new AppError("برای این عملیات دسترسی ندارید.",403);
  return actor;
}
export async function setSessionCookie(token: string) {
  (await cookies()).set(COOKIE_NAME,token,{httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV === "production",path:"/",maxAge:24*60*60});
}
export async function clearSessionCookie() { (await cookies()).delete(COOKIE_NAME); }
export async function logout() {
  const actor = await currentActor();
  if(actor) await getDb().$transaction(async tx=>{
    await setAuditActor(tx,actor.id);
    await tx.session.update({where:{id:actor.sessionId},data:{revokedAt:new Date()}});
    await audit(tx,actor.id,"LOGOUT","Session",actor.sessionId);
  });
  await clearSessionCookie();
}
export async function recordActivity() {
  const actor = await requireActor();
  await getDb().$transaction(async tx=>{
    await setAuditActor(tx,actor.id);
    const now = new Date();
    const changed = await tx.session.updateMany({where:{id:actor.sessionId,revokedAt:null,lastSeenAt:{lt:new Date(now.getTime()-60000)}},data:{lastSeenAt:now}});
    if(changed.count) await audit(tx,actor.id,"SESSION_ACTIVITY","Session",actor.sessionId,undefined,{lastSeenAt:now});
  });
}
export async function changePassword(input: {currentPassword: string; newPassword:string}) {
  const actor = await requireActor();
  const next = passwordSchema.parse(input.newPassword);
  const nextHash = await hash(next,12);
  await getDb().$transaction(async tx=>{
    await setAuditActor(tx,actor.id);
    await transactionLock(tx,`password:${actor.id}`);
    const user = await tx.user.findUniqueOrThrow({where:{id:actor.id}});
    if(!user.active || !await compare(input.currentPassword,user.passwordHash)) throw new AppError("رمز فعلی صحیح نیست.");
    await tx.user.update({where:{id:actor.id},data:{passwordHash:nextHash}});
    await tx.session.updateMany({where:{userId:actor.id,revokedAt:null},data:{revokedAt:new Date()}});
    await audit(tx,actor.id,"PASSWORD_CHANGED","User",actor.id,undefined,{sessionsRevoked:true});
  });
  await clearSessionCookie();
}
