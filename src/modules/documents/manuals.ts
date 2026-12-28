import { readFile, stat } from "node:fs/promises";
import { listRevisions, readRevision } from "./manual-revisions";
import path from "node:path";

export const manualIds = [
  "disk", "mx-chassis", "fc-nullblk", "iscsi-setup", "iscsi-test", "minisas-hdd", "minisas-ssd",
];

export const manualsRoot = path.join(process.cwd(), "resources", "manuals");

export function normalizeSearch(text: string) {
  return text.toLowerCase().replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/[\s\u200c]+/g, " ").trim();
}

export async function readManualSource(id: string, selectedRevision?: number) {
  if (!manualIds.includes(id)) return null;
  const versions = [...await listRevisions(id), 0];
  const revision = selectedRevision ?? versions[0];
  if (!versions.includes(revision)) return null;
  const metadata = { id, revision, versions };
  if (revision) return { ...metadata, ...await readRevision(id, revision) };
  const file = path.join(manualsRoot, id, "guide.md");
  const [source, info] = await Promise.all([readFile(file, "utf8"), stat(file)]);
  return { ...metadata, source, filename: id + ".md", updatedAt: info.mtime };
}

export async function readManual(id: string, selectedRevision?: number) {
  const manual = await readManualSource(id, selectedRevision);
  if (!manual) return null;
  const { source, ...metadata } = manual;
  const [header, ...lines] = source.trim().split(/\r?\n/);
  const sections: { title: string; anchor: string; depth: number; lines: string[] }[] = [];
  let inCode = false;
  for (const line of lines) {
    if (line === "~~~") inCode = !inCode;
    const heading = !inCode && /^(#{2,4}) (.+)$/.exec(line);
    if (heading) {
      sections.push({ title: heading[2], depth: heading[1].length, anchor: `section-${sections.length + 1}`, lines: [] });
    } else {
      if (!sections.length && line.trim()) sections.push({ title: "", depth: 2, anchor: "introduction", lines: [] });
      sections.at(-1)?.lines.push(line);
    }
  }
  return { ...metadata, body: lines.join("\n").trim(), title: header.replace(/^# /, ""), sections };
}

