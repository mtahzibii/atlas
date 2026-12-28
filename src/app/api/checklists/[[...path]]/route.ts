import { checklistFilename } from "@/modules/checklists/view";
import { randomUUID } from "node:crypto";
import { api, AppError, assertSameOrigin, jsonBody } from "@/lib/http";
import { requireActor } from "@/modules/auth/service";
import { documentData, documents, options, publish, publishReference, saveAnswers, stepChecklist } from "@/modules/checklists/service";
import { renderDocument } from "@/modules/checklists/render";
import { pdf } from "@/modules/checklists/pdf";
import type { DocumentContent } from "@/modules/checklists/core";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path?: string[] }> };
export async function GET(request: Request, context: Context) { return api(async () => {
  await requireActor(); const p = (await context.params).path ?? [];
  if (p.length === 2 && p[0] === "steps") return Response.json(await stepChecklist(p[1]));
  if (p.join("/") === "options") return Response.json(await options());
  if (p.join("/") === "documents") {
    const query = new URL(request.url).searchParams;
    return Response.json(await documents(query.get("q") ?? "", Object.fromEntries(query)));
  }
  if (p.length === 3 && p[0] === "documents" && ["print", "pdf"].includes(p[2])) {
    const row = await documentData(p[1]), nonce = randomUUID(), html = await renderDocument(row.content as unknown as DocumentContent, row.sha256, nonce);
    if (p[2] === "pdf") return new Response(new Uint8Array(await pdf(html)), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(checklistFilename((row.content as unknown as DocumentContent).title, 'pdf')).replace(/'/g, '%27')}`, "X-Content-Type-Options": "nosniff" } });
    return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": `default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; frame-ancestors 'self'` } });
  }
  throw new AppError("مسیر پیدا نشد.", 404);
}); }
export async function POST(request: Request, context: Context) { return api(async () => {
  await requireActor(); assertSameOrigin(request); const p = (await context.params).path ?? [], body = await jsonBody(request, 2 * 1024 * 1024);
  if (p.join("/") === "templates") return Response.json(await publish(body), { status: 201 });
  if (p.join("/") === "references") return Response.json(await publishReference(body), { status: 201 });
  if (p.length === 2 && p[0] === "instances") return Response.json(await saveAnswers(p[1], body));
  throw new AppError("مسیر پیدا نشد.", 404);
}); }
