import { api, AppError, assertSameOrigin, jsonBody } from "@/lib/http";
import { requireActor } from "@/modules/auth/service";
import { editionSettings, changeEdition, advanceCounter, createOrder, editOrder, editUnit, getIdentifierSettings, listProduction, orderAction, orderDetail, orderOverview, previewOrder, productionFilters, productionLookups, productionOptions, productionBom, saveIdentifierSettings, savePurpose, unitAction, unitDetail } from "@/modules/production/service";
import { downloadOrderFile, uploadOrderFile } from "@/modules/production/files";
import { exportProduction } from "@/modules/production/export";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path?: string[] }> };
export async function GET(request: Request, context: Context) { return api(async () => {
  const route = (await context.params).path ?? [], key = route.join("/");
  const params = new URL(request.url).searchParams;
  const summary = params.get("view") === "summary";
  if (key === "options") return Response.json(summary ? await productionFilters() : params.get("view") === "detail" ? await productionLookups() : await productionOptions());
  if (route.length === 1 && (key === "orders" || key === "units")) {
    const filters = Object.fromEntries([...params].filter(([, value]) => value));
    return Response.json(await listProduction(key, filters, false, summary));
  }
  // Match named exports before the two-segment detail routes validate a UUID.
  if (route.length === 2 && route[1] === "export" && (route[0] === "orders" || route[0] === "units")) {
    await requireActor();
    return exportProduction(route[0], Object.fromEntries([...params].filter(([, value]) => value)));
  }
  if (route.length === 2 && route[0] === "orders") return Response.json(params.get("view")==="detail" ? await orderOverview(route[1]) : await orderDetail(route[1]));
  if (route.length === 2 && route[0] === "units") return Response.json(await unitDetail(route[1]));
  await requireActor();
  if(key==="lom-editions")return Response.json(await editionSettings());
  if (key === "identifier-settings") return Response.json(await getIdentifierSettings());
  if (route.length === 2 && route[0] === "boms") return Response.json(await productionBom(route[1]));
  if (route.length === 2 && route[0] === "files") return downloadOrderFile(route[1]);
  throw new AppError("مسیر پیدا نشد.", 404);
}); }
export async function POST(request: Request, context: Context) { return api(async () => {
  const route = (await context.params).path ?? [], key = route.join("/");
  const file = route.length === 3 && route[0] === "orders" && route[2] === "files";
  assertSameOrigin(request, file ? "application/octet-stream" : "application/json"); await requireActor();
  if (file) return Response.json(await uploadOrderFile(request, route[1]), { status: 201 });
  const body = await jsonBody(request, 1024 * 1024);
  if(key==="lom-editions")return Response.json(await changeEdition(body));
  if (key === "preview") return Response.json(await previewOrder(body));
  if (key === "orders") return Response.json(await createOrder(body), { status: 201 });
  if (key === "purposes") return Response.json(await savePurpose(body), { status: 201 });
  if (key === "identifier-settings") return Response.json(await saveIdentifierSettings(body));
  if (key === "identifier-counter") return Response.json(await advanceCounter(body));
  if (route.length === 3 && route[2] === "actions" && route[0] === "units") return Response.json(await unitAction(route[1], body));
  if (route.length === 3 && route[2] === "actions" && route[0] === "orders") return Response.json(await orderAction(route[1], body));
  throw new AppError("مسیر پیدا نشد.", 404);
}); }
export async function PATCH(request: Request, context: Context) { return api(async () => {
  assertSameOrigin(request); await requireActor(); const route = (await context.params).path ?? [], body = await jsonBody(request);
  if (route.length === 2 && route[0] === "units") return Response.json(await editUnit(route[1], body));
  if (route.length === 2 && route[0] === "orders") return Response.json(await editOrder(route[1], body));
  if (route.length === 2 && route[0] === "purposes") return Response.json(await savePurpose(body, route[1]));
  throw new AppError("مسیر پیدا نشد.", 404);
}); }
