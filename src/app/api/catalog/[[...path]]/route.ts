import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { api, AppError, assertSameOrigin, jsonBody } from "@/lib/http";
import { requireActor } from "@/modules/auth/service";
import { catalogOverview, saveBom, saveCategory, saveCustomer, savePart, saveProduct } from "@/modules/catalog/service";
import { previewImport, commitImport } from "@/modules/catalog/import-service";
import { parseProjectExcel } from "@/modules/catalog/excel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path?: string[] }> };
export async function GET(_request: Request, context: Context) { return api(async () => {
  const route = (await context.params).path ?? [];
  if (route.length) throw new AppError("مسیر پیدا نشد.", 404);
  return Response.json(await catalogOverview());
}); }
async function write(request: Request, context: Context) { return api(async () => {
  assertSameOrigin(request);
  await requireActor("catalog.manage");
  const route = (await context.params).path ?? [];
  const [collection, id] = route;
  const body = await jsonBody(request, collection === "import" ? 3 * 1024 * 1024 : 512 * 1024);
  if (collection === "import" && request.method === "POST" && route.length === 2) {
    if (id === "preview") {
      const data = z.discriminatedUnion("source", [z.object({ source: z.literal("project") }), z.object({ source: z.literal("upload"), productsFile: z.string().max(1500000).regex(/^[A-Za-z0-9+/]+={0,2}$/), componentsFile: z.string().max(1500000).regex(/^[A-Za-z0-9+/]+={0,2}$/) })]).parse(body);
      try {
        const [products, components] = data.source === "project" ? await Promise.all([readFile(path.join(process.cwd(), "resources/catalog/products.xlsx")), readFile(path.join(process.cwd(), "resources/catalog/components.xlsx"))]) : [Buffer.from(data.productsFile, "base64"), Buffer.from(data.componentsFile, "base64")];
        return Response.json(await previewImport(await parseProjectExcel(products, components)));
      } catch (error) {
        if (error instanceof AppError) throw error;
        throw new AppError("خواندن Excel انجام نشد؛ ساختار دو فایل و مقادیر ثابت سلول‌ها را بررسی کنید.");
      }
    }
    if (id === "validate") return Response.json(await previewImport(body));
    if (id === "commit") return Response.json(await commitImport(body));
  }
  if (route.length === 1 && request.method === "POST") {
    const result = collection === "categories" ? await saveCategory(body) : collection === "parts" ? await savePart(body) : collection === "products" ? await saveProduct(body) : collection === "customers" ? await saveCustomer(body) : collection === "boms" ? await saveBom(body) : null;
    if (result) return Response.json(result, { status: 201 });
  }
  if (route.length === 2 && request.method === "PATCH") {
    const result = collection === "categories" ? await saveCategory(body, id) : collection === "parts" ? await savePart(body, id) : collection === "products" ? await saveProduct(body, id) : collection === "customers" ? await saveCustomer(body, id) : null;
    if (result) return Response.json(result);
  }
  throw new AppError("مسیر پیدا نشد.", 404);
}); }
export const POST = write;
export const PATCH = write;
