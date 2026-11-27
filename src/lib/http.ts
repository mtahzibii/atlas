import { ZodError } from "zod";
import { Prisma } from "../generated/prisma/client";
export class AppError extends Error { constructor(message: string, public status = 400) { super(message); } }
// AUTH/NFR-11: explicit CSRF defense for cookie-authenticated JSON mutations.
export function assertSameOrigin(request: Request, contentType = "application/json") {
  const origin = request.headers.get("origin");
  const url = new URL(request.url);
  // Next.js normalizes loopback URLs to localhost; Host retains the browser's authority.
  const expectedOrigin = new URL(`${url.protocol}//${request.headers.get("host") ?? url.host}`).origin;
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== expectedOrigin)) throw new AppError("درخواست از مبدا غیرمجاز است.",403);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== contentType) throw new AppError("قالب درخواست معتبر نیست.",415);
}
export async function jsonBody(request: Request, maxBytes = 65536) {
  if (Number(request.headers.get("content-length")) > maxBytes) throw new AppError("درخواست بیش از حد بزرگ است.",413);
  // Bound actual bytes too: Content-Length is optional and may not be trustworthy.
  const reader = request.body?.getReader();
  if (!reader) throw new AppError("متن درخواست معتبر نیست.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw new AppError("درخواست بیش از حد بزرگ است.", 413); }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (error) { if (error instanceof AppError) throw error; throw new AppError("متن درخواست معتبر نیست."); }
}
export async function api(handler: () => Promise<Response>) {
  try { const response=await handler();response.headers.set("Cache-Control","no-store");return response; }
  catch(error) {
    if(error instanceof AppError) return Response.json({error:error.message},{status:error.status});
    if(error instanceof ZodError) {
      const message=error.issues[0]?.message??"";
      return Response.json({error:/[\u0600-\u06ff]/.test(message)?message:"داده‌های ارسالی معتبر نیستند؛ مقادیر فرم را بررسی کنید."},{status:400});
    }
    if(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return Response.json({error:"نام کاربری یا کد نقش تکراری است."},{status:409});
    console.error("Atlas request failed", error instanceof Error ? error.name : "UnknownError");
    return Response.json({error:"عملیات انجام نشد؛ اتصال پایگاه داده و اجرای migration را بررسی کنید."},{status:500});
  }
}
