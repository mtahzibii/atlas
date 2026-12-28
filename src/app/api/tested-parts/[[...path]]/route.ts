import { api, AppError, assertSameOrigin, jsonBody } from "@/lib/http";
import { requireActor } from "@/modules/auth/service";
import { createBatch, changePart, checkSerials, listTestedParts, testedDetail, testedOptions } from "@/modules/tested-parts/service";
import { downloadLog, uploadLog } from "@/modules/tested-parts/files";
import { testedPartsWorkbook } from "@/modules/tested-parts/export";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path?: string[] }> };
const filters = (request: Request) => Object.fromEntries([...new URL(request.url).searchParams].filter(([, value]) => value !== ""));
export async function GET(request: Request, context: Context) { return api(async () => {
  const route = (await context.params).path ?? [];
  if (!route.length) return Response.json(await listTestedParts(filters(request)));
  if (route.length === 1 && route[0] === "options") return Response.json(await testedOptions());
  await requireActor();
  if (route.length === 2 && route[0] === "files") return downloadLog(route[1]);
  if (route.length === 1 && route[0] === "export") {
    const applied = filters(request);
    const { items } = await listTestedParts(applied, true);
    return new Response(new Uint8Array(await testedPartsWorkbook(items, applied)), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="tested-parts.xlsx"' } });
  }
  if (route.length === 1) return Response.json(await testedDetail(route[0]));
  throw new AppError("مسیر پیدا نشد.", 404);
}); }
export async function POST(request: Request, context: Context) { return api(async () => {
  const route = (await context.params).path ?? [];
  const isFile = route.length === 3 && ["batches", "parts"].includes(route[0]) && route[2] === "files";
  assertSameOrigin(request, isFile ? "application/octet-stream" : "application/json"); await requireActor();
  if (isFile) return Response.json(await uploadLog(request, route[0] === "batches" ? "batch" : "part", route[1]), { status: 201 });
  if (route.join("/") === "batches") return Response.json(await createBatch(await jsonBody(request, 2 * 1024 * 1024)), { status: 201 });
  if (route.join("/") === "serials/check") return Response.json(await checkSerials(await jsonBody(request, 256 * 1024)));
  throw new AppError("مسیر پیدا نشد.", 404);
}); }
export async function PATCH(request: Request, context: Context) { return api(async () => {
  assertSameOrigin(request); await requireActor(); const route = (await context.params).path ?? [];
  if (route.length !== 1) throw new AppError("مسیر پیدا نشد.", 404);
  return Response.json(await changePart(route[0], await jsonBody(request)));
}); }
