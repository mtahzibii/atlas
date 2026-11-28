import { api, AppError } from "@/lib/http";
import { globalSearch, searchOptions, unitSearch, exportUnits } from "@/modules/search/service";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request, context: { params: Promise<{ path?: string[] }> }) { return api(async () => {
  const p = (await context.params).path ?? [], q = new URL(request.url).searchParams, filters = Object.fromEntries([...q].filter(([, v]) => v));
  if (!p.length) return Response.json(await globalSearch(q.get("q") ?? ""));
  if (p.join("/") === "options") return Response.json(await searchOptions());
  if (p.join("/") === "units") return Response.json(await unitSearch(filters));
  if (p.join("/") === "units/export") return new Response(new Uint8Array(await exportUnits(filters)), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="atlas-search.xlsx"' } });
  throw new AppError("مسیر پیدا نشد.", 404);
}); }
