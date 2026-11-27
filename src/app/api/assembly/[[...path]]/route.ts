import { api, AppError, assertSameOrigin, jsonBody } from "@/lib/http";
import { requireActor } from "@/modules/auth/service";
import { changeComponent, decidePlan, inspectSerials, install, partHistory, requestPlan, setDisposition, unitParts } from "@/modules/assembly/service";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path?: string[] }> };
export async function GET(request: Request, context: Context) { return api(async () => {
  await requireActor(); const route = (await context.params).path ?? [];
  if (route.length === 2 && route[0] === "units") return Response.json(await unitParts(route[1]));
  if (route.join("/") === "history") return Response.json(await partHistory(new URL(request.url).searchParams.get("serial") ?? ""));
  throw new AppError("مسیر پیدا نشد.", 404);
}); }
export async function POST(request: Request, context: Context) { return api(async () => {
  assertSameOrigin(request); await requireActor(); const route = (await context.params).path ?? [], body = await jsonBody(request, 1024 * 1024);
  if (route.length === 3 && route[0] === "units") {
    if (route[2] === "check") return Response.json(await inspectSerials(route[1], body));
    if (route[2] === "install") return Response.json(await install(route[1], body), { status: 201 });
    if (route[2] === "plan") return Response.json(await requestPlan(route[1], body), { status: 201 });
  }
  if (route.length === 2 && route[0] === "components") return Response.json(await changeComponent(route[1], body));
  if (route.length === 2 && route[0] === "changes") return Response.json(await decidePlan(route[1], body));
  if (route.length === 2 && route[0] === "disposition") return Response.json(await setDisposition(route[1], body));
  throw new AppError("مسیر پیدا نشد.", 404);
}); }
