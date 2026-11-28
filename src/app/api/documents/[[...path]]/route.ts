import { api, AppError, assertSameOrigin, jsonBody } from "@/lib/http";
import { requireActor } from "@/modules/auth/service";
import { attachVersion, contextDocuments, documentDetail, documentList, documentOptions, removeLink } from "@/modules/documents/service";
import { fileResponse, uploadVersion } from "@/modules/documents/files";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path?: string[] }> };
async function read(request: Request, context: Context, head = false) { return api(async () => {
  await requireActor(); const p = (await context.params).path ?? [], q = new URL(request.url).searchParams;
  if (p.length === 3 && p[0] === "versions" && ["download", "preview"].includes(p[2])) return fileResponse(request, p[1], p[2] === "preview", head);
  if (head) throw new AppError("مسیر پیدا نشد.", 404);
  if (!p.length) return Response.json(await documentList(Object.fromEntries(q)));
  if (p.join("/") === "options") return Response.json(await documentOptions(q.get("q") ?? ""));
  if (p.length === 2 && ["steps", "units", "models"].includes(p[0])) return Response.json(await contextDocuments(({ steps: "STEP", units: "UNIT", models: "MODEL" } as const)[p[0] as "steps" | "units" | "models"], p[1]));
  if (p.length === 1) return Response.json(await documentDetail(p[0]));
  throw new AppError("مسیر پیدا نشد.", 404);
}); }
export const GET = (r: Request, c: Context) => read(r, c);
export const HEAD = (r: Request, c: Context) => read(r, c, true);
export async function POST(request: Request, context: Context) { return api(async () => {
  await requireActor(); const p = (await context.params).path ?? [], file = !p.length || p.length === 2 && p[1] === "versions";
  assertSameOrigin(request, file ? "application/octet-stream" : "application/json");
  if (file) return Response.json(await uploadVersion(request, p[0]), { status: 201 });
  const body = await jsonBody(request, 65536);
  if (p.join("/") === "links") return Response.json(await attachVersion(body), { status: 201 });
  if (p.length === 3 && p[0] === "links" && p[2] === "remove") return Response.json(await removeLink(p[1], body));
  throw new AppError("مسیر پیدا نشد.", 404);
}); }
