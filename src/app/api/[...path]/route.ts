import { z } from "zod";
import { api, AppError, assertSameOrigin, jsonBody } from "@/lib/http";
import { authenticate, changePassword, clearSessionCookie, currentActor, logout, recordActivity, setSessionCookie } from "@/modules/auth/service";
import { accessStatus, manageAccess, overview, listAudit, saveUser, saveRole, resetPassword, saveSecurity } from "@/modules/admin/service";
type Context = {params:Promise<{path:string[]}>};
export const dynamic = "force-dynamic";
export async function GET(request:Request,context:Context) { return api(async()=>{
  const {path} = await context.params;
  const route = path.join("/");
  if(route === "auth/me") { const actor = await currentActor(); if(!actor) throw new AppError("دوباره وارد شوید.",401); return Response.json(actor); }
  if(route === "admin/access") return Response.json(await accessStatus(),{headers:{"Cache-Control":"no-store"}});
  if(route === "admin/overview") return Response.json(await overview());
  if(route === "admin/audit") { const url = new URL(request.url); return Response.json(await listAudit({q:url.searchParams.get("q")??"",page:url.searchParams.get("page")??1})); }
  throw new AppError("مسیر پیدا نشد.",404);
}); }
export async function POST(request:Request,context:Context) { return api(async()=>{
  assertSameOrigin(request);
  const {path} = await context.params;
  const route = path.join("/");
  const body = await jsonBody(request);
  if(route === "auth/login") { await setSessionCookie(await authenticate(body)); return Response.json({ok:true}); }
  if(route === "auth/logout") { await logout(); return Response.json({ok:true}); }
  if(route === "auth/activity") { await recordActivity(); return Response.json({ok:true}); }
  if(route === "auth/password") {
    const data = z.object({currentPassword:z.string().min(1).max(200),newPassword:z.string()}).parse(body);
    await changePassword(data); await clearSessionCookie(); return Response.json({ok:true});
  }
  if(route === "admin/access") return Response.json(await manageAccess(body));
  if(route === "admin/users") return Response.json(await saveUser(body),{status:201});
  if(route === "admin/roles") return Response.json(await saveRole(body),{status:201});
  if(path.length === 4 && path[0] === "admin" && path[1] === "users" && path[3] === "password") return Response.json(await resetPassword(path[2],body));
  throw new AppError("مسیر پیدا نشد.",404);
}); }
export async function PATCH(request:Request,context:Context) { return api(async()=>{
  assertSameOrigin(request);
  const {path} = await context.params;
  const body = await jsonBody(request);
  if(path.join("/") === "admin/security") return Response.json(await saveSecurity(body));
  if(path.length === 3 && path[0] === "admin" && path[1] === "users") return Response.json(await saveUser(body,path[2]));
  if(path.length === 3 && path[0] === "admin" && path[1] === "roles") return Response.json(await saveRole(body,path[2]));
  throw new AppError("مسیر پیدا نشد.",404);
}); }
