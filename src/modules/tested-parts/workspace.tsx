"use client";
import {RowAction} from "@/components/ui/row-actions";
import { SortHeading } from "@/components/ui/sort-heading";
import { FilterSummary } from "@/components/ui/filter-summary";
import { useListQuery } from "@/components/ui/list-query";
import { usePathname, useSearchParams } from "next/navigation";
import { listHref } from "@/lib/list-navigation";
import { TablePagination } from "@/components/ui/pagination";
import { LoadingState } from "@/components/ui/loading-state";
import { ExportButtons } from "@/components/export-buttons";
import { Toast } from "@/components/toast";
import { DatePicker } from "@/components/date-picker";
import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, Search } from "lucide-react";
import { Badge } from "@/components/ui/design";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select } from "./controls";
import { requestJson } from "@/modules/auth/client";
import { jalaliDate, persianDigits } from "@/lib/date";
import { BatchForm } from "./batch-form";
import { PartDetail } from "./part-detail";
import { statuses, statusNames } from "./policy";
import type { Options, TestedRow } from "./types";
const emptyOptions: Options = { categories: [], models: [], users: [], canManage: false, canStatus: false };
const initialFilters = { q: "", categoryId: "", partModelId: "", from: "", to: "", createdById: "", status: "", result: "" };
export function TestedPartsWorkspace({report=false, embedded=false}:{report?:boolean; embedded?:boolean}={}) {
  const [options, setOptions] = useState(emptyOptions), [data, setData] = useState<{ total: number; items: TestedRow[] }>({ total: 0, items: [] });
  const [optionsLoaded, setOptionsLoaded] = useState(false);
  const { sort, setSort, applied, draft: filters, setDraft: setFilters, page, pageSize, apply, setPage, setPageSize } = useListQuery(initialFilters);
  const [loading, setLoading] = useState(true), [error, setError] = useState(""), [notice, setNotice] = useState(""), [creating, setCreating] = useState(false);
  const pathname = usePathname();
  const selected = useSearchParams().get("part") ?? "";
  function selectPart(id: string) {
    const params = new URLSearchParams(window.location.search);
    if (id) params.set("part", id);
    else params.delete("part");
    const method = id ? "pushState" : "replaceState";
    window.history[method](null, "", listHref(pathname, params));
  }
  const query = new URLSearchParams({ ...applied, sort, page: String(page), pageSize: String(pageSize) }).toString();
  const generation = useRef(0);
  const loadedOptions = useRef<Options | null>(null);
  const load = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    const [access, list] = await Promise.allSettled([loadedOptions.current ?? requestJson("/api/tested-parts/options"), requestJson(`/api/tested-parts?${query}`)]);
    if (request !== generation.current) return;
    const failures: string[] = [];
    setOptionsLoaded(access.status === "fulfilled");
    if (access.status === "fulfilled") { loadedOptions.current=access.value; setOptions(access.value); }
    else failures.push(`دریافت دسترسی و مدل‌های قطعه انجام نشد: ${(access.reason as Error).message}`);
    if (list.status === "fulfilled") setData(list.value);
    else failures.push(`دریافت فهرست قطعات انجام نشد: ${(list.reason as Error).message}`);
    setError(failures.join(" — ")); setLoading(false);
  }, [query]);
  useEffect(() => { void load(); return () => { generation.current++; }; }, [load]);
  const updateFilter = (name: keyof typeof initialFilters, value: string) => setFilters(current => ({ ...current, [name]: value, ...(name === "categoryId" ? { partModelId: "" } : {}) }));
  return <section className="flex min-w-0 flex-col gap-6">
    {!embedded && <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="mt-1 text-2xl font-bold">قطعات تست‌شده</h1><p className="mt-0.5 text-sm leading-6 text-muted-foreground">ثبت سریال‌ها، نتیجه تست و لاگ‌ها؛ آماده برای ردیابی در تولید</p></div></div>}
    {!embedded && optionsLoaded && !options.canManage && <p role="note" className="text-sm leading-7 text-muted-foreground">حساب شما دسترسی مشاهده دارد؛ برای افزودن قطعه، ادمین باید مجوز «ثبت قطعات تست‌شده و لاگ‌ها» را به یکی از نقش‌های شما بدهد.</p>}
    {optionsLoaded && options.canManage && !options.models.some(model => model.active && options.categories.some(category => category.id === model.categoryId && category.active && category.serialPolicy !== "NONE")) && <p role="note" className="text-sm leading-7 text-warning">برای ثبت قطعه، ابتدا باید یک دسته سریال‌دار و مدل فعال در <a href="/catalog" className="underline">کاتالوگ</a> تعریف شود. سپس از «ثبت قطعه تست‌شده» سریال‌ها و نتیجه تست را ثبت کنید.</p>}
    {error && <p role="alert" className="panel p-4 text-danger">{error}<Button variant="outline" className="mr-3" onClick={() => void load()}>تلاش دوباره</Button></p>}
    {notice && <Toast message={notice}/>}
    {creating ? <BatchForm options={options} onCancel={() => setCreating(false)} onSaved={batch => { setCreating(false); selectPart(batch.parts[0]?.id ?? ""); const attachmentError = (batch as typeof batch & { attachmentError?: string }).attachmentError; setNotice(`گروه ${batch.code} با ${persianDigits(batch.parts.length)} قطعه ثبت شد.${attachmentError ? ` بارگذاری یک یا چند فایل کامل نشد: ${attachmentError}؛ رکوردهای قطعات ثبت شده‌اند.` : ""}`); void load(); }}/> : selected ? <PartDetail key={selected} id={selected} options={options} onChanged={load} onBack={()=>selectPart("")}/> : <>
      <form className="panel atlas-filter space-y-3 p-4" onSubmit={e => { e.preventDefault(); apply(filters); }}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Field label="جستجوی سریال، مدل یا گروه"><Input value={filters.q} onChange={e => updateFilter("q", e.target.value)}/></Field><Select label="فیلتر دسته" value={filters.categoryId} onChange={v => updateFilter("categoryId", v)}><option value="">همه دسته‌ها</option>{options.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select><Select label="فیلتر مدل" value={filters.partModelId} onChange={v => updateFilter("partModelId", v)}><option value="">همه مدل‌ها</option>{options.models.filter(p => !filters.categoryId || p.categoryId === filters.categoryId).map(p => <option key={p.id} value={p.id}>{p.partNumber} — {p.name}</option>)}</Select><DatePicker label="از تاریخ تست" value={filters.from} onChange={value => updateFilter("from", value)}/><DatePicker label="تا تاریخ تست" value={filters.to} onChange={value => updateFilter("to", value)}/><Select searchable label="ثبت‌کننده" value={filters.createdById} onChange={v => updateFilter("createdById", v)}><option value="">همه ثبت‌کنندگان</option>{options.users.map(u => <option key={u.id} value={u.id}>{u.displayName}</option>)}</Select><Select label="فیلتر وضعیت" value={filters.status} onChange={v => updateFilter("status", v)}><option value="">همه وضعیت‌ها</option>{statuses.map(v => <option key={v} value={v}>{statusNames[v]}</option>)}</Select><Select label="فیلتر نتیجه" value={filters.result} onChange={v => updateFilter("result", v)}><option value="">همه نتایج</option><option value="PASS">قبول</option><option value="FAIL">رد</option></Select></div>
        <div className="flex flex-wrap gap-3"><Button disabled={loading} type="submit"><Search size={17}/>اعمال فیلتر</Button><Button variant="reset" type="button" disabled={loading} onClick={() => { apply(initialFilters); }}>پاک کردن فیلترها</Button></div>
      </form>
<FilterSummary filters={applied}/>
      {!report && !creating && !selected && <div className="flex justify-end"><Button disabled={loading || !optionsLoaded || !options.canManage} onClick={() => { setCreating(true); setNotice(""); }}><Plus size={18}/>ثبت قطعه تست‌شده</Button></div>}
      <div className="panel min-w-0 p-5"><div className="mb-4 flex flex-wrap items-center gap-3 text-sm"><span>{persianDigits(data.total)} قطعه</span><span className="text-muted-foreground">صفحه {persianDigits(page)}</span><ExportButtons excelHref={`/api/tested-parts/export?${new URLSearchParams({...applied,sort})}`} pdfHref={`/api/workflow/reports/pdf?${new URLSearchParams({...applied,sort,kind:"parts"})}`}/></div>{loading ? <LoadingState message="در حال دریافت قطعات…"/> : <div className="atlas-table-region overflow-x-auto" role="region" aria-label="جدول نتایج" tabIndex={0}><table className="w-full text-right text-sm"><thead><tr className="border-b border-border text-muted-foreground">{["سریال / گروه", "دسته / مدل", "تاریخ تست", "ثبت‌کننده", "نتیجه", "وضعیت / محل استفاده", "شناسه تولید", "جزئیات"].map(h => <SortHeading key={h} label={h} field={h === "شناسه تولید" ? "productionId" : h === "تاریخ تست" ? "testedAt" : undefined} sort={sort} onSort={setSort}/>)}</tr></thead><tbody>{data.items.map(p => <tr key={p.id} className="border-b border-border"><td className="p-3"><strong dir="ltr" className="block text-right">{p.serial}</strong><small dir="ltr" className="text-muted-foreground">{p.batch.code}</small></td><td className="p-3"><p>{p.partModel.category.name}</p><small dir="ltr">{p.partModel.partNumber}</small></td><td className="whitespace-nowrap p-3">{jalaliDate(p.testedAt)}</td><td className="p-3">{p.createdBy.displayName}</td><td className="p-3"><Badge tone={p.result==="PASS"?"success":"danger"}>{p.result === "PASS" ? "قبول" : "رد"}</Badge></td><td className="p-3"><Badge tone={p.status==="FREE"?"success":p.status==="DEFECTIVE"?"danger":p.installedUnitId?"brand":"neutral"}>{statusNames[p.status]}</Badge>{p.installedUnitLabel && <small>{p.installedUnitLabel}</small>}</td><td className="p-3 tabular-nums">{p.installedUnit?.identifierSequence ?? "—"}</td><td className="p-3"><RowAction label={`مشاهده جزییات ${p.serial}`} onClick={()=>selectPart(p.id)}/></td></tr>)}</tbody></table>{!data.items.length && <p className="py-12 text-center text-muted-foreground">{Object.values(applied).some(Boolean) ? "قطعه‌ای مطابق فیلترها یافت نشد." : options.canManage ? "هنوز قطعه تست‌شده‌ای ثبت نشده است؛ از «ثبت قطعه تست‌شده» شروع کنید." : "هنوز قطعه تست‌شده‌ای ثبت نشده است."}</p>}</div>}
        <TablePagination page={page} total={data.total} size={pageSize} disabled={loading} onPageChange={setPage} onSizeChange={setPageSize}/>
      </div>
    </>}
  </section>;
}
