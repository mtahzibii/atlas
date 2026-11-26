import { ZodError } from "zod";
import { Prisma } from "@/generated/prisma/client";
export class AppError extends Error { constructor(message: string, public status = 400) { super(message); } }
// AUTH/NFR-11: explicit CSRF defense for cookie-authenticated JSON mutations.
export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== new URL(request.url).origin)) throw new AppError("درخواست از مبدا غیرمجاز است.",403);
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new AppError("قالب درخواست معتبر نیست.",415);
}
export async function jsonBody(request: Request) {
  if (Number(request.headers.get("content-length")) > 65536) throw new AppError("درخواست بیش از حد بزرگ است.",413);
  try { return await request.json(); } catch { throw new AppError("متن درخواست معتبر نیست."); }
}
export async function api(handler: () => Promise<Response>) {
  try { return await handler(); }
  catch(error) {
    if(error instanceof AppError) return Response.json({error:error.message},{status:error.status});
    if(error instanceof ZodError) return Response.json({error:error.issues[0]?.message ?? "داده‌ها معتبر نیستند."},{status:400});
    if(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return Response.json({error:"نام کاربری یا کد نقش تکراری است."},{status:409});
    console.error("Atlas request failed", error instanceof Error ? error.name : "UnknownError");
    return Response.json({error:"عملیات انجام نشد؛ اتصال پایگاه داده و اجرای migration را بررسی کنید."},{status:500});
  }
}
