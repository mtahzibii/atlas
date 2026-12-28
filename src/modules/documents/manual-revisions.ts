import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { AppError } from "@/lib/http";

export const manualEdit = z.object({
  revision: z.number().int().nonnegative(),
  title: z.string().trim().min(1).max(200).regex(/^[^\r\n]+$/),
  filename: z.string().trim().min(4).max(150).regex(/^(?![. ])(?!.*[. ]\.md$)(?!(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$))[^<>:"/\\|?*\x00-\x1f\u202a-\u202e]+\.md$/i, "نام فایل Markdown معتبر نیست."),
  body: z.string().trim().min(1).max(400000),
});

function directory(id: string) {
  return path.resolve(process.env.ATLAS_E2E === "1" ? `.cache/e2e-manuals-${process.env.ATLAS_E2E_PORT ?? "3100"}` : "storage/manuals", id);
}

export async function listRevisions(id: string) {
  try {
    return (await readdir(directory(id))).filter(name => /^[1-9]\d*$/.test(name))
      .map(Number).filter(Number.isSafeInteger).sort((a, b) => b - a);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function latestRevision(id: string) {
  return (await listRevisions(id))[0] ?? 0;
}

export async function readRevision(id: string, revision: number) {
  const folder = path.join(directory(id), String(revision));
  const [filename] = await readdir(folder);
  const file = path.join(folder, filename);
  const [source, info] = await Promise.all([readFile(file, "utf8"), stat(file)]);
  return { filename, source, updatedAt: info.mtime };
}

export async function saveRevision(id: string, edit: z.infer<typeof manualEdit>) {
  const folder = directory(id);
  const conflict = () => new AppError("نسخهٔ جدیدتری ذخیره شده است. پیش از ویرایش دوباره، صفحه را تازه کنید.", 409);
  if (await latestRevision(id) !== edit.revision) throw conflict();
  await mkdir(folder, { recursive: true });
  const temporary = await mkdtemp(path.join(folder, ".draft-"));
  try {
    await writeFile(path.join(temporary, edit.filename), `# ${edit.title}\n\n${edit.body}\n`);
    // Publishing a non-empty directory also prevents concurrent writers replacing a revision.
    await rename(temporary, path.join(folder, String(edit.revision + 1)));
  } catch (error) {
    if (await latestRevision(id) > edit.revision) throw conflict();
    throw error;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
