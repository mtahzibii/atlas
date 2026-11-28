import type { Context } from "./core";
import type { Sections } from "./policy";
export function resolvedReference(item: Sections[number]["items"][number], context: Context) { return !item.referenceKey ? "" : context.references.filter(r => !item.referencePartModelId || r.partModelId === item.referencePartModelId).flatMap(r => r.values.filter(v => v.key === item.referenceKey).map(v => `${r.partNumber} · ${v.label}: ${v.value} (مرجع ${r.version})`)).join("؛ "); }
