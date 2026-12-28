import type { Context } from "./core";
import type { Sections } from "./policy";
// Completion is recorded in the immutable document, not inferred from its version:
// a submitted legacy attempt can gain a second, directly completed document.
export function documentStatus(content: unknown) {
  if (content && typeof content === "object" && !Array.isArray(content)) {
    const record = content as { completionMode?: unknown; approver?: unknown };
    if (record.completionMode === "DIRECT") return "ثبت‌شده توسط انجام‌دهنده";
    if (record.approver && typeof record.approver === "object" && "id" in record.approver && typeof record.approver.id === "string" && record.approver.id) return "تأییدشده";
  }
  return "فاقد تأیید نهایی";
}
export function resolvedReference(item: Sections[number]["items"][number], context: Context) { if(item.expectedVersion) return "نسخه مورد انتظار "+item.expectedVersion; return !item.referenceKey ? "" : context.references.filter(r => !item.referencePartModelId || r.partModelId === item.referencePartModelId).flatMap(r => r.values.filter(v => v.key === item.referenceKey).map(v => `${r.partNumber} · ${v.label}: ${v.value} (مرجع ${r.version})`)).join("؛ "); }

export function checklistFilename(title: string, extension: "pdf" | "xlsx") {
  const name = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").trim().replace(/[. ]+$/, "");
  return (name || "چک‌لیست") + "." + extension;
}
