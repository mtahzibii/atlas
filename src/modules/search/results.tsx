"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { detailHref, listHref } from "@/lib/list-navigation";

import { ArrowUpLeft, Boxes, ClipboardList, Cpu, FileText, ScanBarcode, SearchX, Server, UserRound, Users } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { LoadingState } from "@/components/ui/loading-state";
import { Button } from "@/components/ui/button";
import { persianDigits } from "@/lib/date";
import type { SearchItem } from "./service";

const categories = [
  { kind: "units", name: "دستگاه‌ها", Icon: Server },
  { kind: "orders", name: "سفارش‌های تولید", Icon: ClipboardList },
  { kind: "customers", name: "مشتریان", Icon: Users },
  { kind: "products", name: "مدل‌های محصول", Icon: Boxes },
  { kind: "parts", name: "مدل‌های قطعه", Icon: Cpu },
  { kind: "serials", name: "سریال قطعات", Icon: ScanBarcode },
  { kind: "documents", name: "مستندات", Icon: FileText },
  { kind: "users", name: "کاربران", Icon: UserRound },
];

function ResultGroups({ items, page, onNavigate }: { items: SearchItem[]; page: boolean; onNavigate?: () => void }) {
  const id = useId();
  const pathname = usePathname();
  const search = useSearchParams();
  const source = listHref(pathname, new URLSearchParams(search.toString()));
  const selected = page ? (search.get("group") ?? "") : "";
  function setSelected(value: string) {
    const params = new URLSearchParams(window.location.search);
    if (value) params.set("group", value);
    else params.delete("group");
    window.history.replaceState(null, "", listHref(pathname, params));
  }
  const groups = categories.map(category => ({
    ...category,
    rows: items.filter(item => item.kind === category.kind),
  })).filter(group => group.rows.length > 0);
  const filtered = groups.filter(group => group.kind === selected);
  const visible = filtered.length ? filtered : groups;
  const totalCount = groups.reduce((total, group) => total + group.rows.length, 0);
  const count = visible.reduce((total, group) => total + group.rows.length, 0);

  if (!groups.length) return <div className={page ? "panel flex flex-wrap items-center gap-3 p-5 text-sm" : "text-sm"}>
    {page && <SearchX size={19} aria-hidden className="text-muted-foreground"/>}
    نتیجه‌ای پیدا نشد.
  </div>;

  return <div className="space-y-3">
    {page && <header className="panel space-y-3 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold">نتایج جستجو</h2>
        <p role="status" className="text-xs text-muted-foreground">{filtered.length ? "نمایش " + persianDigits(count) + " از " + persianDigits(totalCount) + " نتیجه" : persianDigits(totalCount) + " نتیجه در " + persianDigits(groups.length) + " بخش"}</p>
      </div>
      {groups.length > 1 && <div role="group" aria-label="دسته‌بندی نتایج" className="atlas-section-nav">
        <Button type="button" variant={selected ? "outline" : "default"} aria-pressed={!filtered.length} onClick={() => setSelected("")}>
          همه نتایج <span className="tabular-nums">{persianDigits(items.length)}</span>
        </Button>
        {groups.map(group => <Button key={group.kind} type="button" variant={selected === group.kind ? "default" : "outline"}
          aria-pressed={selected === group.kind} onClick={() => setSelected(group.kind)}>
          {group.name} <span className="tabular-nums">{persianDigits(group.rows.length)}</span>
        </Button>)}
      </div>}
    </header>}
    <div className={page && visible.length > 1 ? "grid min-w-0 items-start gap-3 xl:grid-cols-2" : "space-y-3"}>
      {visible.map(({ kind, name, Icon, rows }) => <section key={kind} aria-labelledby={`${id}-${kind}`}
        className={page ? "panel min-w-0 overflow-hidden" : "min-w-0"}>
        <div className={page ? "flex items-center gap-2 border-b border-border bg-muted/40 px-4 py-3" : "mb-1 flex items-center gap-2"}>
          {page && <Icon size={17} aria-hidden className="shrink-0 text-primary"/>}
          <h3 id={`${id}-${kind}`} className={page ? "flex-1 text-sm font-bold" : "text-xs font-bold text-muted-foreground"}>{name}</h3>
          {page && <span className="rounded-full bg-card px-2 py-0.5 text-xs tabular-nums text-muted-foreground">{persianDigits(rows.length)}</span>}
        </div>
        <ul className={page ? "divide-y divide-border" : undefined}>
          {rows.map(row => <li key={row.id}>
            <a className={page
              ? "group flex min-h-12 items-center justify-between gap-3 px-4 py-2.5 hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-offset-[-2px]"
              : "block min-h-11 rounded-xl px-3 py-2 hover:bg-muted"} href={page ? detailHref(row.href, source) : row.href} onClick={onNavigate}>
              <div className="min-w-0 flex-1">
                <strong className="block wrap-anywhere text-sm"><bdi>{row.title}</bdi></strong>
                {row.description && <p className="mt-1 wrap-anywhere text-xs leading-5 text-muted-foreground"><bdi>{row.description}</bdi></p>}
              </div>
              {page && <ArrowUpLeft size={16} aria-hidden className="shrink-0 text-muted-foreground group-hover:text-primary"/>}
            </a>
          </li>)}
        </ul>
      </section>)}
    </div>
  </div>;
}

export function SearchResults({ query, onNavigate, layout = "quick" }: {
  query: string; onNavigate?: () => void; layout?: "quick" | "page";
}) {
  const [result, setResult] = useState<{ query: string; items: SearchItem[]; error: string }>();
  const term = query.trim();
  const valid = term.length >= 2 && term.length <= 100;
  const page = layout === "page";
  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: controller.signal });
        const value = await response.json();
        if (!response.ok) throw new Error(value.error ?? "جستجو انجام نشد.");
        if (!controller.signal.aborted) setResult({ query: term, items: value.items, error: "" });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ query: term, items: [], error: (error as Error).message });
      }
    }, page ? 0 : 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [term, valid, page]);

  if (!valid) return <p className="text-xs leading-7 text-muted-foreground">برای جستجوی شناسه، سریال، سفارش، مشتری، پارت‌نامبر یا کاربر، بین ۲ تا ۱۰۰ حرف بنویسید.</p>;
  const current = result?.query === term ? result : undefined;
  return <section aria-label="نتایج جستجوی سراسری" className="min-w-0 space-y-3">
    {!current ? <LoadingState message="در حال جستجو…"/>
      : current.error ? <p role="alert" className="text-sm text-danger">{current.error}</p>
      : <ResultGroups key={term} items={current.items} page={page} onNavigate={onNavigate}/>}
    {!page && <a className="inline-block py-2 text-sm text-primary underline" href={`/search?q=${encodeURIComponent(term)}`} onClick={onNavigate}>جستجوی پیشرفته</a>}
  </section>;
}
