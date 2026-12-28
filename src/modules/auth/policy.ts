import { z } from "zod";
export const permissionKeys = ["users.manage", "roles.manage", "audit.read", "settings.manage", "catalog.manage", "tested-parts.manage", "tested-parts.status", "production.manage", "production.control","production.delivery","production.summary","checklists.reorder","parts.manage","parts.approve","parts.replace","parts.disposition","workflow.execute","workflow.approve","workflow.control","workflow.configure","checklists.configure","documents.manage"] as const;
export type Permission = typeof permissionKeys[number];
export function isSystemPermission(key:string) {
  return ["users.manage","roles.manage","settings.manage","audit.read"].includes(key);
}
export type Actor = { id: string; username: string; displayName: string; roleCodes: string[]; permissions: string[]; sessionId: string };
export function hasPermission(actor: Pick<Actor, "permissions">, permission: Permission) { return actor.permissions.includes(permission); }
export const usernameSchema = z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9._-]{2,39}$/, "نام کاربری باید ۳ تا ۴۰ حرف لاتین، عدد، نقطه یا خط باشد و با حرف شروع شود.");
// AUTH-05: bcrypt rejects silent truncation past 72 UTF-8 bytes.
export const passwordSchema = z.string().min(12, "رمز باید حداقل ۱۲ کاراکتر باشد.").max(72,"رمز بیش از حد طولانی است.").refine(v => new TextEncoder().encode(v).length <= 72, "رمز با حروف فارسی باید کوتاه‌تر باشد (حداکثر ۷۲ بایت).");
export const loginSchema = z.object({ username: usernameSchema, password: z.string().min(1,"رمز عبور را وارد کنید.").max(200,"رمز عبور بیش از حد طولانی است.") });
export const securitySchema = z.object({
  idleMinutes:z.number({error:"تعداد دقیقه را وارد کنید."}).int("تعداد دقیقه باید صحیح باشد.").min(5,"حداقل ۵ دقیقه.").max(480,"حداکثر ۴۸۰ دقیقه."),
  maxFailures:z.number({error:"تعداد تلاش را وارد کنید."}).int("تعداد تلاش باید صحیح باشد.").min(3,"حداقل ۳ تلاش.").max(10,"حداکثر ۱۰ تلاش."),
  lockMinutes:z.number({error:"مدت قفل را وارد کنید."}).int("مدت قفل باید صحیح باشد.").min(1,"حداقل یک دقیقه.").max(120,"حداکثر ۱۲۰ دقیقه."),
});
export const securityDefaults = { idleMinutes: 30, maxFailures: 5, lockMinutes: 15 };
export function sessionIsValid(session: { revokedAt: Date | null; expiresAt: Date; lastSeenAt: Date; user: { active: boolean } }, idleMinutes: number, now = new Date()) {
  return session.user.active && !session.revokedAt && session.expiresAt > now && now.getTime() - session.lastSeenAt.getTime() < idleMinutes * 60000;
}
