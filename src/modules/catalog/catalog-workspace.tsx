"use client";
import { RowAction } from "@/components/ui/row-actions";
import { CustomerFields } from "../customers/fields";
import { CustomerActions } from "../customers/actions";
import { CustomerWebsite } from "../customers/website";
import { RemoveCatalog } from "./remove-catalog";
import { detailHref } from "@/lib/list-navigation";

import { metricMotion } from "@/components/ui/metric-motion";
import { PaginatedTable } from "@/components/ui/pagination";
import { LoadingState } from "@/components/ui/loading-state";
import { Toast } from "@/components/toast";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { TableProperties, Boxes, CircuitBoard, ClipboardList, Layers3, Plus, X, Users, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requestJson } from "@/modules/auth/client";
import { persianDigits } from "@/lib/date";
import { families } from "./schemas";
import type { CatalogData, Category, Part, Product, Customer } from "./types";
import { ProductComparison } from "./product-comparison";
import { BomEditor } from "./bom-editor";
import { ProductionSettings } from "@/modules/production/settings";
import { emptyOptions } from "@/modules/production/types";
import { CatalogImportPanel } from "./import-panel";

export function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="grid gap-2 text-sm"><span>{label}</span>{children}</label>; }
import { Select } from "@/modules/tested-parts/controls";
export { Select };
export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) { return <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="size-5 accent-primary"/>{label}</label>; }
const empty: CatalogData = { categories: [], parts: [], products: [], customers: [], boms: [], alternatives: [], canManage: false };
const serialNames: Record<string, string> = { REQUIRED: "الزامی", OPTIONAL: "اختیاری", NONE: "ندارد" };
type Kind = "categories" | "parts" | "products" | "customers";
type Draft = { id?: string; name: string; active: boolean; serialPolicy: string; requiresTest: boolean; categoryId: string; partNumber: string; companyCode: string; manufacturer: string; description: string; alternativeIds: string[]; family: string; unitType: string; chassisBrand: string; controllerModel: string; code: string; abbreviation: string; address: string; activity: string; website: string; logoData: string };
const fresh = (): Draft => ({ name: "", active: true, serialPolicy: "REQUIRED", requiresTest: false, categoryId: "", partNumber: "", companyCode: "", manufacturer: "", description: "", alternativeIds: [], family: "SAB-HB", unitType: "DPE", chassisBrand: "", controllerModel: "", code: "", abbreviation:"", address:"", activity:"", website:"", logoData:"" });
export function CatalogWorkspace() {
  const [data, setData] = useState(empty), [tab, setTab] = useState("products"), [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [kind, setKind] = useState<Kind>("products"), [draft, setDraft] = useState(fresh), [saving, setSaving] = useState(false), [dialogError, setDialogError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const load = useCallback(async () => { try { setData(await requestJson("/api/catalog")); setError(""); } catch (e) { setError((e as Error).message); } finally { setLoading(false); } }, []);
  useEffect(() => { void load(); const section=new URLSearchParams(window.location.search).get("tab"); if(section==="compare" || section==="customers" || section==="boms")setTab(section); }, [load]);
  function open(type: Kind, value?: Category | Part | Product | Customer) {
    const base = { ...fresh(), categoryId: data.categories.find(c => c.active)?.id ?? "", ...value, companyCode: value && "companyCode" in value ? value.companyCode ?? "" : "", code: value && "code" in value ? value.code ?? "" : "" };
    if (type === "parts" && value) base.alternativeIds = data.alternatives.filter(a => a.fromId === value.id || a.toId === value.id).map(a => a.fromId === value.id ? a.toId : a.fromId);
    setKind(type); setDraft(base); setDialogError(""); dialog.current?.showModal();
  }
  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft(d => ({ ...d, [key]: value }));
  useEffect(()=>{if(data.canManage && new URLSearchParams(window.location.search).get("tab")==="production-settings")setTab("production-settings");},[data.canManage]);
  const tabs = [{ id: "products", label: "محصولات", icon: Boxes }, { id:"compare", label:"مقایسه پارت‌نامبرها", icon:TableProperties }, { id: "parts", label: "قطعات", icon: CircuitBoard }, { id: "categories", label: "دسته‌بندی قطعات", icon: Layers3 }, { id: "customers", label: "مشتریان", icon: Users }, { id: "boms", label: "نسخه‌های LOM", icon: Layers3 }, ...(data.canManage ? [{ id:"production-settings",label:"تنظیمات تولید",icon:Layers3 }, { id: "import", label: "ورود از Excel", icon: FileSpreadsheet }] : [])];
  const matches = (value: unknown) => JSON.stringify(value,(key,v)=>key==="logoData"?undefined:v).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const rowActions = (type: Exclude<Kind,"customers">, value: Category | Part | Product) => data.canManage && <div className="flex items-center gap-1"><RowAction edit label={`ویرایش ${value.name}`} onClick={()=>open(type,value)}/>{data.canDelete&&(<RemoveCatalog kind={type} id={value.id} name={value.name} reload={load}/>)}</div>;
  return <section className="min-w-0 space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="mt-2 text-2xl font-bold">کاتالوگ و LOM</h1><p className="mt-2 text-sm leading-7 text-muted-foreground">مدل‌های محصول، قطعات مجاز و نسخه‌های محفوظ فهرست قطعات تولید</p></div><span className="rounded-full bg-teal-50 px-4 py-2 text-xs text-primary">{data.canManage ? "دسترسی ثبت و ویرایش" : "دسترسی مشاهده"}</span></div>
    {error && <p role="alert" className="panel p-4 text-danger">{error}<Button className="mr-4" variant="outline" onClick={() => void load()}>تلاش دوباره</Button></p>}
    {notice && <Toast message={notice}/>}
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {[
        { label: "محصول", count: data.products.length, Icon: Boxes, tint: "[--metric-tint:var(--color-emerald-600)]", tone: "bg-emerald-50 text-emerald-700" },
        { label: "مدل قطعه", count: data.parts.length, Icon: CircuitBoard, tint: "[--metric-tint:var(--color-amber-500)]", tone: "bg-amber-50 text-amber-700" },
        { label: "نسخه LOM", count: data.boms.length, Icon: ClipboardList, tint: "[--metric-tint:var(--primary)]", tone: "bg-primary/10 text-primary" },
        { label: "دسته قطعه", count: data.categories.length, Icon: Layers3, tint: "[--metric-tint:var(--color-indigo-500)]", tone: "bg-indigo-50 text-indigo-700" },
      ].map(({ label, count, Icon, tint, tone }) => <div key={label} {...metricMotion} className={`atlas-metric panel min-w-0 p-4 sm:p-5 ${tint}`}>
        <span className={`grid size-10 place-items-center rounded-xl ring-1 ring-current/10 ${tone}`}><Icon size={22} aria-hidden/></span>
        <p className="mt-3 text-sm font-medium text-muted-foreground">{label}</p>
        <strong className="mt-1 block text-3xl tabular-nums">{persianDigits(count)}</strong>
      </div>)}
    </div>
    <nav aria-label="بخش‌های کاتالوگ" className="atlas-section-nav">{tabs.map(({ id, label, icon: Icon }) => <Button key={id} disabled={loading} variant={tab === id ? "default" : "outline"} aria-pressed={tab === id} onClick={() => { setTab(id); setQuery(""); }}><Icon size={17}/>{label}</Button>)}</nav>
    {loading ? <LoadingState message="در حال دریافت کاتالوگ…"/> : tab === "compare" ? <ProductComparison data={data}/> : tab === "boms" ? <BomEditor data={data} reload={load}/> : tab === "import" ? <CatalogImportPanel versions={[...new Set(data.boms.map(b=>b.version))].sort((a,b)=>a-b)} canImportV2={data.canImportV2} reload={load}/> : tab === "production-settings" ? <CatalogProductionSettings/> : <div className="panel p-4 md:p-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><Field label="جستجو در کاتالوگ"><Input value={query} onChange={e => setQuery(e.target.value)} placeholder={tab === "parts" ? "نام، پارت‌نامبر یا کد کالای شرکتی" : "نام، پارت‌نامبر یا خانواده"}/></Field>{data.canManage && <Button onClick={() => open(tab as Kind)}><Plus size={17}/>افزودن {tab === "products" ? "محصول" : tab === "parts" ? "قطعه" : tab === "customers" ? "مشتری" : "دسته"}</Button>}</div>
      <div className="overflow-x-auto"><PaginatedTable className="w-full text-right text-sm" head={<thead><tr className="border-b border-border text-muted-foreground">{(tab === "products" ? ["پارت‌نامبر / مدل", "خانواده / نوع", "آخرین LOM استاندارد", "وضعیت", "عملیات"] : tab === "parts" ? ["پارت‌نامبر / قطعه", "کد کالای شرکتی", "دسته", "سازنده / جایگزین", "وضعیت", "عملیات"] : tab === "categories" ? ["نام دسته", "سریال", "نیازمند تست", "وضعیت", "عملیات"] : ["نام مشتری", "کد", "توضیح", "آدرس اینترنتی", "وضعیت", "جزئیات"]).map(h => <th className="p-3 font-medium" key={h}>{h}</th>)}</tr></thead>} key={tab} rows={[tab === "products" && data.products.filter(matches).map(p => { const bom = data.boms.find(b => b.productModelId === p.id && !b.customerId && !b.orderReference); return <tr key={p.id} className="border-b border-border"><td className="p-3"><strong dir="ltr" className="block text-right">{p.partNumber}</strong><p dir="ltr" className="mt-1 max-w-sm text-right text-xs text-muted-foreground">{p.name}</p></td><td className="p-3"><span dir="ltr">{p.family} / {p.unitType}</span><p className="mt-1 text-xs">{p.chassisBrand}</p></td><td className="p-3">{bom ? <Button variant="ghost" onClick={() => setTab("boms")}>نسخه {persianDigits(bom.version)}</Button> : <span className="text-warning">LOM ارائه نشده</span>}</td><td className="p-3">{p.active ? "فعال" : "غیرفعال"}</td><td className="p-3">{rowActions("products", p)}</td></tr>; }),
tab === "parts" && data.parts.filter(matches).map(p => <tr key={p.id} className="border-b border-border"><td className="p-3"><strong dir="ltr" className="block text-right">{p.partNumber}</strong><p className="mt-1 text-xs">{p.name}</p></td><td className="p-3"><bdi>{p.companyCode || "—"}</bdi></td><td className="p-3">{data.categories.find(c => c.id === p.categoryId)?.name}</td><td className="p-3"><p>{p.manufacturer || "—"}</p><p className="text-xs text-muted-foreground">{persianDigits(data.alternatives.filter(a => a.fromId === p.id || a.toId === p.id).length)} جایگزین مجاز</p></td><td className="p-3">{p.active ? "فعال" : "غیرفعال"}</td><td className="p-3">{rowActions("parts", p)}</td></tr>),
tab === "categories" && data.categories.filter(matches).map(c => <tr key={c.id} className="border-b border-border"><td className="p-3 font-medium">{c.name}</td><td className="p-3">{serialNames[c.serialPolicy]}</td><td className="p-3">{c.requiresTest ? "بله" : "خیر"}</td><td className="p-3">{c.active ? "فعال" : "غیرفعال"}</td><td className="p-3">{rowActions("categories", c)}</td></tr>),
tab === "customers" && data.customers.filter(matches).map(c => <tr key={c.id} className="border-b border-border"><td className="p-3 font-medium">{c.name}</td><td className="p-3">{c.code || "—"}</td><td className="max-w-xs p-3">{c.description}</td><td className="p-3"><CustomerWebsite website={c.website} name={c.name}/></td><td className="p-3">{c.active ? "فعال" : "غیرفعال"}</td><td className="p-3"><CustomerActions id={c.id} name={c.name} href={detailHref("/customers/"+c.id,"/catalog?tab=customers")} canManage={data.canManage} canDelete={!!data.canDelete} onEdit={()=>open("customers",c)}/></td></tr>)]} /></div>
      {!data[tab as Kind]?.filter(matches).length && <p className="py-12 text-center text-sm text-muted-foreground">رکوردی یافت نشد.{data.canManage && " یک رکورد اضافه کنید یا اطلاعات اولیه را از Excel وارد کنید."}</p>}
    </div>}
    <dialog ref={dialog} aria-labelledby="catalog-edit-title" className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%_-_2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-6 text-foreground shadow-xl backdrop:bg-slate-950/50">
      <div className="mb-6 flex items-center justify-between"><h2 id="catalog-edit-title" className="text-xl font-bold">{draft.id ? "ویرایش" : "افزودن"} {kind === "categories" ? "دسته قطعه" : kind === "parts" ? "مدل قطعه" : kind === "products" ? "مدل محصول" : "مشتری"}</h2><Button variant="ghost" aria-label="بستن فرم کاتالوگ" onClick={() => dialog.current?.close()}><X/></Button></div>
      <form className="space-y-4" onSubmit={async e => { e.preventDefault(); setSaving(true); setDialogError(""); try { await requestJson(`/api/catalog/${kind}${draft.id ? `/${draft.id}` : ""}`, draft.id ? "PATCH" : "POST", draft); await load(); dialog.current?.close(); setNotice("اطلاعات ذخیره و در تاریخچه ثبت شد."); } catch (e) { setDialogError((e as Error).message); } finally { setSaving(false); } }}>
        {dialogError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-danger">{dialogError}</p>}
        <Field label={kind === "products" ? "نام انگلیسی مدل" : kind === "customers" ? "نام مشتری" : "نام"}><Input autoFocus required value={draft.name} onChange={e => update("name", e.target.value)}/></Field>
        {(kind === "parts" || kind === "products") && <Field label="پارت‌نامبر"><Input dir="ltr" required value={draft.partNumber} onChange={e => update("partNumber", e.target.value)}/></Field>}
        {kind === "parts" && <Field label="کد کالای شرکتی"><Input dir="auto" maxLength={100} value={draft.companyCode} onChange={e => update("companyCode", e.target.value)}/></Field>}
        {kind === "categories" && <><Select label="سیاست ثبت سریال" value={draft.serialPolicy} onChange={v => update("serialPolicy", v)}>{Object.entries(serialNames).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select><Check label="باید از قطعات تست‌شده باشد" checked={draft.requiresTest} onChange={v => update("requiresTest", v)}/></>}
        {kind === "parts" && <><Select label="دسته قطعه" value={draft.categoryId} onChange={v => setDraft(d => ({ ...d, categoryId: v, alternativeIds: [] }))}><option value="">انتخاب دسته</option>{data.categories.filter(c => c.active).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select><Field label="سازنده"><Input value={draft.manufacturer} onChange={e => update("manufacturer", e.target.value)}/></Field><fieldset className="rounded-xl border border-border p-3"><legend className="px-2 text-sm">جایگزین‌های مجاز (دوطرفه)</legend><div className="max-h-40 overflow-y-auto">{data.parts.filter(p => p.active && p.categoryId === draft.categoryId && p.id !== draft.id).map(p => <Check key={p.id} label={`${p.partNumber} — ${p.name}`} checked={draft.alternativeIds.includes(p.id)} onChange={v => update("alternativeIds", v ? [...draft.alternativeIds, p.id] : draft.alternativeIds.filter(id => id !== p.id))}/>)}</div></fieldset></>}
        {kind === "products" && <><Select label="خانواده" value={draft.family} onChange={v => setDraft(d => ({ ...d, family: v, unitType: v === "Enclosure" ? "DAE" : "DPE" }))}>{families.map(f => <option key={f}>{f}</option>)}</Select><p className="text-sm">نوع دستگاه: <b dir="ltr">{draft.unitType}</b></p><Select label="برند شاسی" value={draft.chassisBrand} onChange={v => update("chassisBrand", v)}><option value="">مشخص نشده</option>{["SuperMicro", "Chenbro", "Gooxi"].map(v => <option key={v}>{v}</option>)}</Select><Field label="مدل کنترلر"><Input dir="ltr" value={draft.controllerModel} onChange={e => update("controllerModel", e.target.value)}/></Field></>}
        {kind === "customers" && <CustomerFields draft={draft} update={update} setDialogError={setDialogError}/>}
        {kind !== "categories" && <Field label="توضیحات"><textarea className="min-h-24 rounded-xl border border-border bg-card p-3" value={draft.description} onChange={e => update("description", e.target.value)}/></Field>}
        <Check label="فعال" checked={draft.active} onChange={v => update("active", v)}/><div className="flex gap-3 border-t border-border pt-4"><Button disabled={saving} type="submit">{saving ? "در حال ذخیره…" : "ذخیره"}</Button><Button type="button" variant="outline" onClick={() => dialog.current?.close()}>انصراف</Button></div>
      </form>
    </dialog>
  </section>;
}

function CatalogProductionSettings(){const [options,setOptions]=useState(emptyOptions),[error,setError]=useState("");const load=useCallback(async()=>{try{setOptions(await requestJson("/api/production/options"));setError("");}catch(e){setError((e as Error).message);}},[]);useEffect(()=>{void load();},[load]);return <>{error && <p role="alert">{error}</p>}<ProductionSettings options={options}/></>;}
