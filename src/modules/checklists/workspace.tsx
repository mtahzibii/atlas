"use client";
import { detailHref } from "@/lib/list-navigation";
import { FilterSummary } from "@/components/ui/filter-summary";
import { TablePagination } from "@/components/ui/pagination";
import { useListQuery } from "@/components/ui/list-query";
import { LoadingState } from "@/components/ui/loading-state";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requestJson } from "@/modules/auth/client";
import { jalaliDate, persianDigits } from "@/lib/date";
import { sectionsSchema } from "./policy";
import { documentStatus } from "./view";
import type { documents } from "./service";
import type { JsonDates } from "@/modules/assembly/types";
const checklistFilters = { q: "" };
export function ChecklistWorkspace() {
  const [data, setData] = useState<JsonDates<Awaited<ReturnType<typeof documents>>> | null>(null), [error, setError] = useState("");
  const { applied, draft, setDraft, page, pageSize, apply, setPage, setPageSize, currentHref } = useListQuery(checklistFilters);
  const generation = useRef(0);
  const load = useCallback(async () => { const current = ++generation.current; try { const value = await requestJson(`/api/checklists/documents?${new URLSearchParams({ q: applied.q, page: String(page), pageSize: String(pageSize) })}`); if (current === generation.current) { setData(value); setError(""); } } catch (e) { if (current === generation.current) setError((e as Error).message); } }, [applied, page, pageSize]);
  useEffect(() => { void load(); return () => { generation.current++; }; }, [load]);
  return <section className="min-w-0 space-y-5"><header className="flex flex-wrap justify-between gap-3"><div><h1 className="text-2xl font-bold">چک‌لیست‌های تولید</h1><p className="mt-3 text-sm leading-8 text-muted-foreground">تکمیل فرم از تب مراحل دستگاه انجام می‌شود؛ اینجا اسناد ثبت‌شده و نسخه‌های تأییدشده در دسترس‌اند.</p></div>{data?.canConfigure && <Button asChild><a href="/checklist-settings">مدیریت قالب‌ها و مراجع</a></Button>}</header>{error && <p role="alert" className="panel p-4 text-danger">{error}</p>}<form className="atlas-filter panel flex flex-wrap gap-3 p-4" onSubmit={e => { e.preventDefault(); apply(draft); }}><Input aria-label="جستجوی شناسه دستگاه در چک‌لیست‌ها" value={draft.q} onChange={e => setDraft({ q: e.target.value })} className="max-w-sm"/><Button type="submit">جستجو</Button></form>
<FilterSummary filters={applied}/>{data && <section className="panel p-5 space-y-3"><h2 className="font-bold">چک‌لیست‌های مرجع تولید</h2><p className="text-sm text-muted-foreground">برای تکمیل الکترونیکی، دستگاه مورد نظر را باز کرده و مرحله مرتبط را شروع کنید.</p>{data.templates.map(t=><details key={t.id} className="rounded-xl border border-border p-4"><summary className="cursor-pointer font-medium">{t.title} · نسخه {persianDigits(t.version)}</summary>{sectionsSchema.parse(t.sections).map(s=><section key={s.id} className="mt-4"><h3 className="font-bold text-sm">{s.title}</h3><ul className="space-y-2 mt-2">{s.items.map(i=><li key={i.id} className="flex gap-2 text-sm leading-7"><span aria-hidden>{i.kind==="NOTE"?"•":"☐"}</span>{i.text}</li>)}</ul></section>)}<Button asChild variant="outline" className="mt-4"><a href="/units">انتخاب دستگاه برای تکمیل</a></Button></details>)}</section>}{!data ? <LoadingState message="دریافت اسناد…"/> : <section className="panel space-y-4 p-4"><p className="text-sm">{persianDigits(data.total)} سند</p><div className="atlas-table-region overflow-x-auto" role="region" aria-label="جدول نتایج" tabIndex={0}><table className="w-full text-right text-sm"><thead><tr>{["شناسه تولید", "دستگاه", "چک‌لیست", "تلاش / نسخه", "وضعیت", "خروجی"].map(h => <th key={h} className="p-3">{h}</th>)}</tr></thead><tbody>{data.items.map(d => <tr key={d.id} className="border-t border-border"><td className="p-3">{d.instance.binding.step.run.unit.identifierSequence}</td><td className="p-3"><a href={detailHref(`/units/${d.instance.binding.step.run.unit.id}?tab=steps`, currentHref)} className="text-primary underline" dir="ltr">{d.instance.binding.step.run.unit.identifier}</a></td><td className="p-3">{d.instance.binding.template.title}<p className="mt-2 text-xs">{jalaliDate(d.createdAt)}</p></td><td className="p-3">{persianDigits(d.instance.attempt)} / {persianDigits(d.version)}</td><td className="p-3">{documentStatus(d.content)}</td><td className="p-3"><div className="flex gap-3"><a href={`/api/checklists/documents/${d.id}/print`} target="_blank" rel="noreferrer" className="text-primary underline">چاپ A4</a><Button variant="pdf" asChild><a href={`/api/checklists/documents/${d.id}/pdf`}>PDF</a></Button></div></td></tr>)}</tbody></table></div>{!data.items.length && <p className="text-sm">هنوز سند چک‌لیستی ثبت نشده است.</p>}<TablePagination page={page} total={data.total} size={pageSize} onPageChange={setPage} onSizeChange={setPageSize}/></section>}</section>;
}
