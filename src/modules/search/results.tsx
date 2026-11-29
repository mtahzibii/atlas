"use client";
import { LoadingState } from "@/components/ui/loading-state";
import { useEffect, useRef, useState } from "react";
import type { SearchItem } from "./service";
const names: Record<string, string> = { units: "دستگاه‌ها", orders: "سفارش‌ها", customers: "مشتریان", products: "مدل‌های محصول", parts: "مدل‌های قطعه", serials: "سریال قطعات", users: "کاربران", documents: "مستندات" };
export function SearchResults({ query, onNavigate }: { query: string; onNavigate?: () => void }) {
  const [items, setItems] = useState<SearchItem[]>([]), [loading, setLoading] = useState(false), [error, setError] = useState(""); const generation = useRef(0);
  useEffect(() => { const current = ++generation.current, controller = new AbortController(); setItems([]); setError(""); setLoading(false); if (query.trim().length < 2 || query.length > 100) return;
    const timer = setTimeout(async () => { setLoading(true); try { const response = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`, { signal: controller.signal }); const value = await response.json(); if (!response.ok) throw new Error(value.error ?? "جستجو انجام نشد."); if (current === generation.current) setItems(value.items); } catch (e) { if (!controller.signal.aborted && current === generation.current) setError((e as Error).message); } finally { if (current === generation.current) setLoading(false); } }, 250);
    return () => { generation.current++; clearTimeout(timer); controller.abort(); };
  }, [query]);
  if (query.trim().length < 2 || query.length > 100) return <p className="text-xs leading-7 text-muted-foreground">برای جستجوی شناسه، سریال، سفارش، مشتری، پارت‌نامبر یا کاربر، بین ۲ تا ۱۰۰ حرف بنویسید.</p>;
  return <section aria-label="نتایج جستجوی سراسری" aria-live="polite" className="space-y-3">{loading && <LoadingState message="در حال جستجو…"/>}{error && <p role="alert" className="text-sm text-danger">{error}</p>}{Object.entries(names).map(([kind, name]) => { const rows = items.filter(i => i.kind === kind); return rows.length ? <section key={kind}><h3 className="mb-2 text-xs font-bold text-muted-foreground">{name}</h3><ul>{rows.map(row => <li key={`${row.kind}-${row.id}`}><a className="block min-h-11 rounded-xl px-3 py-2 hover:bg-muted" href={row.href} onClick={onNavigate}><strong dir="auto" className="break-all text-sm">{row.title}</strong><p dir="auto" className="mt-1 break-all text-xs leading-6 text-muted-foreground">{row.description}</p></a></li>)}</ul></section> : null; })}{!loading && !error && !items.length && <p className="text-sm">نتیجه‌ای پیدا نشد.</p>}<a className="inline-block py-2 text-sm text-primary underline" href={`/search?q=${encodeURIComponent(query)}`} onClick={onNavigate}>جستجوی پیشرفته و خروجی Excel</a></section>;
}
