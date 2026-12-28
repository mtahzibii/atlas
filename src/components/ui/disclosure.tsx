"use client";

import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";

export function Disclosure({ title, meta, children, onOpen }: { onOpen?:()=>void; title: string; meta?: ReactNode; children: ReactNode }) {
  const [opened, setOpened] = useState(false);
  return <details className="group/disclosure min-w-0 rounded-lg border border-border bg-card"
    onToggle={event => { if (event.currentTarget.open) {setOpened(true);onOpen?.();} }}>
    <summary className="flex min-h-11 cursor-pointer rounded-lg transition-colors hover:bg-muted/50 group-open/disclosure:bg-muted/30 list-none flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
      <span className="min-w-0 flex-1 font-semibold">{title}</span>
      {meta && <span className="text-xs text-muted-foreground">{meta}</span>}
      <ChevronDown size={16} aria-hidden className="shrink-0 text-muted-foreground motion-safe:transition-transform group-open/disclosure:rotate-180"/>
    </summary>
    <div className="space-y-2 border-t border-border p-3">{opened && children}</div>
  </details>;
}
