import {standardDownload,standardImport,standardVersion} from "@/modules/catalog/standard-import";
import { getDb } from "@/lib/db";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { api, AppError, assertSameOrigin, jsonBody } from "@/lib/http";
import { requireActor } from "@/modules/auth/service";
import { removalSchema, retireCatalog } from "@/modules/catalog/retirement";
import { catalogMutation, catalogOverview, saveBom, saveCategory, saveCustomer, savePart, saveProduct } from "@/modules/catalog/service";
import { previewImport, commitImport } from "@/modules/catalog/import-service";
import { detailSheets, importDetails } from "@/modules/catalog/detail-import";
import { parseProjectExcel, parseSalesBook, workbook, salesWorkbook } from "@/modules/catalog/excel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path?: string[] }> };
export async function GET(_request: Request, context: Context) { return api(async () => {
  const route = (await context.params).path ?? [];
  if(route.length===3&&route[0]==="import"&&route[1]==="standard"){
    await requireActor("catalog.manage");
    const version=z.coerce.number().int().positive().max(2147483647).parse(route[2]);
    const book=await standardDownload(getDb(),version);
    return new Response(new Uint8Array(await book.xlsx.writeBuffer()),{headers:{"Cache-Control":"private, no-store","Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":"attachment; filename=Atlas-Standard-LOM-v"+version+".xlsx"}});
  }
  if(route.join("/")==="import/template"){
    await requireActor("catalog.manage");
    const bytes=await salesWorkbook().xlsx.writeBuffer();
    return new Response(new Uint8Array(bytes),{headers:{"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":"attachment; filename=Atlas-LOM-v2.xlsx"}});
  }
  if(route.length===2 && route[0]==="customers"){
    await requireActor("catalog.manage");
    const customer=await getDb().customer.findUnique({where:{id:z.string().uuid().parse(route[1])}});
    if(!customer)throw new AppError("مشتری پیدا نشد.",404);
    return Response.json(customer);
  }
  if (route.length) throw new AppError("مسیر پیدا نشد.", 404);
  return Response.json(await catalogOverview());
}); }
async function write(request: Request, context: Context) { return api(async () => {
  assertSameOrigin(request);
  await requireActor("catalog.manage");
  const route = (await context.params).path ?? [];
  const [collection, id] = route;
  const body = await jsonBody(request, collection === "import" ? 3 * 1024 * 1024 : 512 * 1024);
  if (request.method==="POST" && route.length===1 && collection==="removal") {
    const input=removalSchema.parse(body);
    return Response.json(await catalogMutation((tx,actorId,roles)=>retireCatalog(tx,actorId,roles,input)));
  }
  if (collection === "import" && request.method === "POST" && route.length === 2) {
    if(id==="sales"){
      const {file,confirmation}=z.object({
        file:z.string().max(1500000),
        confirmation:z.object({mode:z.enum(["update","new"]).optional(),token:z.string().length(64),selected:z.array(z.string().min(1)).min(1).max(100)}).optional()
      }).parse(body);
      const book=await workbook(Buffer.from(file,"base64")).catch(()=>{throw new AppError("فایل Excel معتبر با حجم کمتر از یک مگابایت انتخاب کنید.");});
      try{
        const version=standardVersion(book);
        if(version)return Response.json(confirmation
          ?await catalogMutation((tx,actorId)=>standardImport(tx,book,version,{actorId,...confirmation}))
          :await standardImport(getDb(),book,version));
        const details=detailSheets(book);
        if(details){
          const result=confirmation
            ? await catalogMutation((tx,actorId)=>importDetails(tx,details,{actorId,...confirmation}))
            : await importDetails(getDb(),details);
          return Response.json(result);
        }
        if(confirmation)throw new AppError("ساختار فایل تغییر کرده است. دوباره بررسی کنید.",409);
        const plan=(()=>{try{return parseSalesBook(book);}
          catch(e){if(e instanceof Error && !(e instanceof z.ZodError))throw new AppError(e.message);throw e;}})();
        return Response.json(await previewImport(plan));
      }catch(e){
        if(e instanceof z.ZodError) throw new AppError("مقادیر ستون‌های اکسل و مشخصات قطعات را بررسی کنید.");
        if(e instanceof Error && e.message.startsWith("فرمول اکسل")) throw new AppError(e.message);
        throw e;
      }
    }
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
