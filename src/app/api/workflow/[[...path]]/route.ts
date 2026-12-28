import { api, AppError, assertSameOrigin, jsonBody } from "@/lib/http";
import { requireActor } from "@/modules/auth/service";
import { approveSelected } from "@/modules/workflow/service";
import { dismissMessages, notificationHistory } from "@/modules/workflow/notifications";
import { act, applyTemplate, dashboard, publishTemplate, templateOptions, unitWorkflow } from "@/modules/workflow/service";
import { downloadFile, uploadFile } from "@/modules/workflow/files";
import { productionReport, exportReport } from "@/modules/workflow/report-service";
import { reportPdf } from "@/modules/workflow/report-pdf";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path?: string[] }> };
export async function GET(request: Request, context: Context) { return api(async () => {
  const p = (await context.params).path ?? [];
  if (p.join("/") === "notifications") return Response.json(await notificationHistory(true),{headers:{"Cache-Control":"private, no-store"}});
  await requireActor();
  if (p.length === 2 && p[0] === "units") return Response.json(await unitWorkflow(p[1]));
  if (p.length === 2 && p[0] === "files") return downloadFile(p[1]);
  if (p.join("/") === "templates") return Response.json(await templateOptions());

  if (p.join("/") === "dashboard") return Response.json(await dashboard());
  if (p.join("/") === "reports") return Response.json(await productionReport(new URL(request.url).searchParams));
  if (p.join("/") === "reports/export") return exportReport(new URL(request.url).searchParams);
  if (p.join("/") === "reports/pdf") return reportPdf(new URL(request.url).searchParams);
  throw new AppError("مسیر پیدا نشد.", 404);
}); }
export async function POST(request: Request, context: Context) { return api(async () => {
  await requireActor(); const p = (await context.params).path ?? [];
  if (p.length === 3 && p[0] === "steps" && p[2] === "files") { assertSameOrigin(request, "application/octet-stream"); return Response.json(await uploadFile(request, p[1]), { status: 201 }); }
  assertSameOrigin(request); const body = await jsonBody(request, 1024 * 1024);
  if (p.join("/")==="notifications/approve") return Response.json(await approveSelected(body));
  if (p.join("/")==="notifications/dismiss") return Response.json(await dismissMessages(body));
  if (p.length === 2 && p[0] === "steps") return Response.json(await act(p[1], body));
  if (p.length === 3 && p[0] === "units" && p[2] === "template") return Response.json(await applyTemplate(p[1], body), { status: 201 });
  if (p.join("/") === "templates") return Response.json(await publishTemplate(body), { status: 201 });
  throw new AppError("مسیر پیدا نشد.", 404);
}); }
