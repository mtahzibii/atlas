import { revalidatePath } from "next/cache";
import { api, AppError, assertSameOrigin, jsonBody } from "@/lib/http";
import { requireActor } from "@/modules/auth/service";
import { manualIds, readManualSource } from "@/modules/documents/manuals";
import { manualEdit, saveRevision } from "@/modules/documents/manual-revisions";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  return api(async () => {
    await requireActor();
    const { id } = await context.params;
    const value = new URL(request.url).searchParams.get("revision");
    const revision = value === null ? undefined : /^(0|[1-9]\d*)$/.test(value) ? Number(value) : NaN;
    const manual = await readManualSource(id, revision);
    if (!manual) throw new AppError("نسخه راهنما پیدا نشد.", 404);
    return new Response(manual.source, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": "attachment; filename=\"guide.md\"; filename*=UTF-8''" + encodeURIComponent(manual.filename).replace(/['()*]/g, character => "%" + character.charCodeAt(0).toString(16)),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}

export async function POST(request: Request, context: Context) {
  return api(async () => {
    await requireActor("documents.manage");
    assertSameOrigin(request);
    const { id } = await context.params;
    if (!manualIds.includes(id)) throw new AppError("راهنما پیدا نشد.", 404);
    const edit = manualEdit.parse(await jsonBody(request, 2_000_000));
    await saveRevision(id, edit);
    revalidatePath("/documents");
    return Response.json({ revision: edit.revision + 1 });
  });
}
