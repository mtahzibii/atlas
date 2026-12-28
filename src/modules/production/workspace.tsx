"use client";
import { ProductionActions } from "./row-actions";

import { SortHeading } from "@/components/ui/sort-heading";
import { FilterSummary } from "@/components/ui/filter-summary";
import { useListQuery } from "@/components/ui/list-query";
import { detailHref } from "@/lib/list-navigation";
import { TablePagination } from "@/components/ui/pagination";
import { LoadingState } from "@/components/ui/loading-state";
import { ExportButtons } from "@/components/export-buttons";
import { Toast } from "@/components/toast";
import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, Search } from "lucide-react";
import { ProductionStatus } from "./status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select } from "@/modules/tested-parts/controls";
import { requestJson } from "@/modules/auth/client";
import { jalaliDate, persianDigits } from "@/lib/date";
import { orderStatusNames, unitStatusNames } from "./policy";
import type { ProductionOptions, Snapshot } from "./types";
import type { listProduction, productionFilters } from "./service";
import dynamic from "next/dynamic";
const OrderForm = dynamic(() => import("./order-form").then(m => m.OrderForm), { loading: () => <LoadingState/> });
type Filters = Awaited<ReturnType<typeof productionFilters>>;
type Listing = Awaited<ReturnType<typeof listProduction>>;
type Initial = { list: Listing; filters: Filters };


const initialFilters = { family:"", productionId: "", q: "", customerId: "", productModelId: "", purposeId: "", status: "" };
const priorityNames: Record<string,string> = { LOW: "کم", NORMAL: "عادی", HIGH: "زیاد", URGENT: "فوری" };
export function ProductionWorkspace({ kind, initial, report = false, embedded = false }: { initial?: Initial; kind: "orders" | "units"; report?: boolean; embedded?: boolean }) {
  const [options, setOptions] = useState<Filters>(initial?.filters ?? {customers:[], products:[], purposes:[], canManage:false,canDelete:false});
  const [rows, setRows] = useState<Listing["items"]>(initial?.list.items ?? []);
  const [total, setTotal] = useState(initial?.list.total ?? 0);
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [creating, setCreating] = useState<ProductionOptions | null>(null);
  const [opening, setOpening] = useState(false);
  async function openOrder() {
    setOpening(true);
    setError("");
    try {
      setCreating(await requestJson("/api/production/options"));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setOpening(false);
    }
  }
  const { sort, setSort, applied, draft: filters, setDraft: setFilters, page, pageSize, apply, setPage, setPageSize, currentHref } = useListQuery(initialFilters);
  const query = new URLSearchParams({ ...applied, sort, page: String(page), pageSize: String(pageSize) }).toString();
  const generation = useRef(0);
  const [optionsError, setOptionsError] = useState("");
  const [optionsReady, setOptionsReady] = useState(!!initial);
  const [optionsAttempt, setOptionsAttempt] = useState(0);
  useEffect(() => {
    if (initial && !optionsAttempt) return;
    let active = true;
    requestJson("/api/production/options?view=summary").then(value => {
      if (active) { setOptions(value); setOptionsReady(true); setOptionsError(""); }
    }).catch((cause: Error) => { if (active) setOptionsError(cause.message); });
    return () => { active = false; };
  }, [initial, optionsAttempt]);
  const load = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const list = await requestJson(`/api/production/${kind}?view=summary&${query}`);
      if (request === generation.current) { setRows(list.items); setTotal(list.total); }
    } catch (cause) {
      if (request === generation.current) setError((cause as Error).message);
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, [kind, query]);
  const initialQuery = useRef(initial ? query : null);
  useEffect(() => {
    if (initialQuery.current === query) return;
    initialQuery.current = null;
    void load();
    return () => { generation.current++; };
  }, [load, query]);
  const update = (key: keyof typeof filters, value: string) => setFilters(current => ({ ...current, ...(key==="family"?{productModelId:"",q:""}:{}), [key]: value }));
  return <section className="flex min-w-0 flex-col gap-6">{!embedded && <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="mt-1 text-2xl font-bold">{kind === "orders" ? "سفارش‌های تولید" : "دستگاه‌ها"}</h1><p className="mt-0.5 text-sm leading-6 text-muted-foreground">{kind === "orders" ? "ثبت سفارش، تأیید شناسه‌ها و پیگیری دستگاه‌های سفارش" : "شناسنامه دستگاه‌ها با LOM محفوظ و ارتباط DPE / DAE"}</p></div><div className="flex flex-wrap gap-2">{kind === "orders" && !creating && !report && <Button disabled={opening || !options.canManage} onClick={() => void openOrder()}><Plus size={17}/>سفارش جدید</Button>}{kind === "units" && options.canManage && <Button asChild variant="outline"><a href="/orders">ایجاد دستگاه از سفارش</a></Button>}</div></div>}
    {(error || optionsError) && <p role="alert" className="panel p-4 text-danger">{[error, optionsError].filter(Boolean).join(" - ")}<Button variant="outline" className="mr-3" onClick={() => { if (optionsError) setOptionsAttempt(n => n + 1); if (error) void load(); }}>تلاش دوباره</Button></p>}{notice && <Toast message={notice}/>}
    {!embedded && optionsReady && !loading && !options.canManage && <p role="note" className="text-sm leading-7 text-muted-foreground">حساب شما مجوز ثبت سفارش ندارد. برای ثبت، مجوز «ثبت سفارش و مشخصات دستگاه» لازم است.</p>}
    {creating ? <OrderForm options={creating} onCancel={() => setCreating(null)} onSaved={async (number, id, uploadError) => { setCreating(null); setNotice(`سفارش و دستگاه‌های آن با شناسه مستقل ثبت شدند.${uploadError ? ` بارگذاری فرم کامل نشد؛ از جزئیات سفارش دوباره اقدام کنید: ${uploadError}` : ""}`); await load(); }}/>
      : <><form className="panel atlas-filter space-y-3 p-4" onSubmit={e => { e.preventDefault(); apply(filters); }}><div className="grid gap-4 md:grid-cols-3">{kind === "units" && <Field label="شناسه تولید"><Input dir="ltr" inputMode="numeric" pattern="[0-9۰-۹٠-٩]+" value={filters.productionId} onChange={e => update("productionId", e.target.value)}/></Field>}{kind==="units"?<Select label="خانواده محصول" value={filters.family} onChange={v=>update("family",v)}><option value="">همه خانواده‌ها</option>{[...new Set(options.products.map(p=>p.family))].sort().map(f=><option key={f} value={f}>{f}</option>)}</Select>:<Field label="شناسه سفارش، شماره سفارش تولید یا شناسه دستگاه"><Input dir="ltr" value={filters.q} onChange={e => update("q", e.target.value)}/></Field>}<Select label="فیلتر مشتری" value={filters.customerId} onChange={v => update("customerId", v)}><option value="">همه مشتریان</option>{options.customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select><Select label="فیلتر مدل محصول" value={filters.productModelId} onChange={v => update("productModelId", v)}><option value="">همه مدل‌ها</option>{options.products.filter(p=>kind==="orders"||!filters.family||p.family===filters.family).map(p => <option key={p.id} value={p.id}>{p.partNumber}</option>)}</Select><Select label="فیلتر هدف تولید" value={filters.purposeId} onChange={v => update("purposeId", v)}><option value="">همه اهداف</option>{options.purposes.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Select><Select label="فیلتر وضعیت" value={filters.status} onChange={v => update("status", v)}><option value="">همه وضعیت‌ها</option>{Object.entries(kind === "orders" ? orderStatusNames : unitStatusNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</Select></div><div className="flex flex-wrap items-center gap-2"><Button disabled={loading} type="submit"><Search size={17}/>اعمال فیلتر</Button><Button type="button" variant="reset" onClick={()=>{apply(initialFilters);}}>پاک کردن فیلترها</Button></div></form>
<FilterSummary filters={applied}/>
      <div className="panel min-w-0 p-5"><div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground"><span>{persianDigits(total)} {kind === "orders" ? "سفارش" : "دستگاه"}</span><ExportButtons excelHref={`/api/production/${kind}/export?${new URLSearchParams({...applied,sort})}`} pdfHref={`/api/workflow/reports/pdf?${new URLSearchParams({...applied,sort,kind})}`}/></div>{loading ? <LoadingState message={kind==="units"?"در حال دریافت دستگاه‌ها…":"در حال دریافت سفارش‌ها…"}/> : <div className="atlas-table-region overflow-x-auto" role="region" aria-label="جدول نتایج" tabIndex={0}><table className="w-full text-right text-sm"><thead><tr className="border-b border-border text-muted-foreground">{(kind === "orders" ? ["سفارش / هدف","شناسه سفارش","تعداد دستگاه تخصیص‌یافته","مدل محصول","اولویت","وضعیت","جزئیات"] : ["شناسه تولید","نوع دستگاه","پارت نامبر دستگاه","مشتری / هدف","مدل محصول","وضعیت","جزئیات"]).map(h => <SortHeading key={h} label={h} field={h === "شناسه تولید" ? "productionId" : h === "شناسه سفارش" ? "orderNumber" : h === "تعداد دستگاه تخصیص‌یافته" ? "unitCount" : undefined} sort={sort || (kind==="units" ? "productionId.desc" : "")} onSort={setSort}/>)}</tr></thead><tbody>{rows.map(row => <tr key={row.id} className="border-b border-border">{"unitCount" in row ? <><td className="p-3">{row.customer?.name ?? row.purpose.name}</td><td dir="ltr" className="p-3">{row.number}</td><td className="p-3">{persianDigits(row.unitCount)}</td><td className="p-3" dir="ltr">{row.productModels?.join("، ") || "—"}</td><td className="p-3">{priorityNames[row.priority]}</td></> : <><td className="p-3">{persianDigits(row.identifierSequence)}</td><td className="p-3">{(row.productSnapshot as Snapshot).family}</td><td className="p-3"><strong dir="ltr">{(row.productSnapshot as Snapshot).partNumber}</strong></td><td className="p-3">{row.customer?.name ?? row.purpose.name}</td><td dir="ltr" className="p-3">{(row.productSnapshot as Snapshot).name}</td></>}<td className="p-3"><ProductionStatus status={row.status} order={kind==="orders"}><span className="whitespace-normal">
        {(kind === "orders" ? orderStatusNames : unitStatusNames)[row.status]}
        {"workflowFocus" in row && ["WAITING", "IN_PRODUCTION", "PAUSED", "RETURNED"].includes(row.status) && row.workflowFocus && <>
          {" ("}<a className="hover:underline focus-visible:underline" href={detailHref("/units/" + row.id + "?tab=steps#stage-" + row.workflowFocus.id, currentHref)}>{row.workflowFocus.title}</a>{")"}
        </>}
      </span></ProductionStatus></td><td className="p-3"><ProductionActions kind={kind} id={row.id} status={row.status} returnTo={currentHref} canManage={options.canManage} canDelete={options.canDelete}/></td></tr>)}</tbody></table>{!rows.length && <p className="py-10 text-center text-sm text-muted-foreground">{Object.values(applied).some(Boolean) ? "موردی مطابق فیلترها یافت نشد." : kind === "orders" ? embedded ? "هنوز سفارشی ثبت نشده است." : "هنوز سفارشی ثبت نشده است؛ از «سفارش جدید» شروع کنید." : "دستگاه‌ها هنگام ثبت سفارش ساخته می‌شوند."}</p>}</div>}<TablePagination page={page} total={total} size={pageSize} disabled={loading} onPageChange={setPage} onSizeChange={setPageSize}/></div></>}
  </section>;
}
