import { readFile } from "node:fs/promises";
import path from "node:path";
import { api, AppError } from "@/lib/http";
import { requireActor } from "@/modules/auth/service";
import { manualIds, manualsRoot } from "@/modules/documents/manuals";

export async function GET(_: Request, { params }: { params: Promise<{ guide: string; image: string }> }) {
  return api(async () => {
    await requireActor();
    const { guide, image } = await params;
    if (!manualIds.includes(guide) || !/^image\d+\.png$/.test(image)) throw new AppError("تصویر پیدا نشد.", 404);
    try {
      const file = await readFile(path.join(manualsRoot, guide, image));
      return new Response(new Uint8Array(file), { headers: { "Content-Type": "image/png" } });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new AppError("تصویر پیدا نشد.", 404);
      throw error;
    }
  });
}
