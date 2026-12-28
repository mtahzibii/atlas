"use client";
import { Info, Plus, GripVertical, ArrowUp, ArrowDown } from "lucide-react";
import { ChecklistHelp } from "./help";
import { SearchMultiSelect } from "@/components/search-select";
import { LoadingState } from "@/components/ui/loading-state";
import { Toast } from "@/components/toast";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select } from "@/modules/tested-parts/controls";
import { requestJson } from "@/modules/auth/client";
import { families } from "@/modules/catalog/schemas";
import { applicability, itemSchema, sectionsSchema, type Item, type Sections } from "./policy";
import type { options } from "./service";
import type { JsonDates } from "@/modules/assembly/types";
import { persianDigits } from "@/lib/date";
type Options = JsonDates<Awaited<ReturnType<typeof options>>>;
function Multiple({ label, values, choices, change }: { label: string; values: string[]; choices: { value: string; label: string }[]; change: (values: string[]) => void }) { return <SearchMultiSelect label={label} values={values} options={choices} onChange={change}/>; }
function ItemEditor({ item, options, update }: { item: Item; options: Options; update: (item: Item) => void }) {
  const [showHelp,setShowHelp]=useState(!!item.help);
  const versionEnabled = item.expectedVersion !== undefined || !!item.referenceKey;
  const conditionGroups = [["خانواده", item.condition.families], ["مدل محصول", item.condition.productModelIds.map(id => options.products.find(product => product.id === id)?.partNumber ?? id)], ["برند شاسی", item.condition.chassisBrands], ["قطعه", item.condition.partModelIds.map(id => options.parts.find(part => part.id === id)?.partNumber ?? id)], ["کنترلر", item.condition.controllerModels]] as const;
  const conditionSummary = conditionGroups.filter(([, values]) => values.length).map(([label, values]) => label + " · " + values.join(" یا ")).join("، و ");
  return <div className="space-y-3"><Field label="متن آیتم"><textarea rows={2} value={item.text} onChange={e => update({ ...item, text: e.target.value })} className="rounded-xl border border-border bg-card p-3"/></Field><Select label="نوع آیتم" value={item.kind} onChange={kind => update({ ...item, kind: kind as Item["kind"] })}><option value="CHECK">تیک بررسی</option><option value="VALUE">تیک و مقدار ورودی (عدد / نسخه / IP)</option><option value="NOTE">راهنما / یادداشت ثابت</option></Select><div className="flex flex-wrap gap-4 text-sm"><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={item.required} onChange={e => update({ ...item, required: e.target.checked })}/>الزامی</label><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={item.allowNa} onChange={e => update({ ...item, allowNa: e.target.checked })}/>اجازه N/A با دلیل</label></div>{item.kind === "VALUE" && <div className="grid gap-3 md:grid-cols-2"><Field label="عنوان مقدار ورودی (مثلاً شماره نسخه)"><Input value={item.valueLabel} onChange={e => update({ ...item, valueLabel: e.target.value })}/></Field><Select label="نوع مقدار" value={item.valueType} onChange={v => update({ ...item, valueType: v as Item["valueType"] })}><option value="TEXT">متن / شماره نسخه</option><option value="IP">نشانی IP</option><option value="NUMBER">عدد</option></Select></div>}<div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
      <label className="flex min-h-9 items-center gap-2">
        <input type="checkbox" checked={showHelp} onChange={event=>{
          setShowHelp(event.target.checked);
          if(!event.target.checked) update({...item,help:""});
        }}/><Info size={16} aria-hidden/> توضیحات آیتم
      </label>
      <label className="flex min-h-9 items-center gap-2">
        <input type="checkbox" checked={versionEnabled} onChange={event=>update({...item,
          expectedVersion:event.target.checked ? "" : undefined,referenceKey:null,referencePartModelId:null
        })}/>نسخهٔ مورد انتظار
      </label>
    </div>
    {showHelp && <Field label="راهنمای آیتم"><textarea rows={2} maxLength={3000} placeholder="توضیحی که با آیکون اطلاعات نمایش داده می‌شود" value={item.help} onChange={e => update({ ...item, help: e.target.value })} className="rounded-xl border border-border bg-card p-3"/></Field>}
    {versionEnabled && <div className="grid items-start gap-3 rounded-xl bg-muted/50 p-3 sm:grid-cols-2">
      <Select label="منبع نسخه" value={item.referenceKey?"reference":"fixed"} onChange={value=>update({...item,
        expectedVersion:value==="fixed"?"":undefined,referenceKey:value==="reference"?"BIOS":null,referencePartModelId:null
      })}>
        <option value="fixed">نسخه مشخص</option><option value="reference">مرجع قطعه</option>
      </Select>
      {!item.referenceKey ? <Field label="شماره نسخه مورد انتظار">
        <Input dir="ltr" maxLength={120} placeholder="1.2.0" value={item.expectedVersion??""} onChange={e=>update({...item,expectedVersion:e.target.value})}/>
      </Field> : <>
        <Select label="مرجع نسخه یا مقدار" value={item.referenceKey} onChange={referenceKey=>update({...item,referenceKey})}>
          {[...new Set([item.referenceKey,"BIOS","IPMI","RC_FW","BACKPLANE",...options.references.flatMap(r=>(r.values as unknown as {key:string}[]).map(v=>v.key))])].map(key=><option key={key} value={key}>{key}</option>)}
        </Select>
        <Select label="مدل قطعه مرجع" value={item.referencePartModelId??""} onChange={v=>update({...item,referencePartModelId:v||null})}>
          <option value="">خودکار از قطعات نصب‌شده دستگاه</option>
          {options.parts.map(p=><option key={p.id} value={p.id}>{p.partNumber} · {p.name}</option>)}
        </Select>
      </>}
    </div>}
    <details className="space-y-3"><summary className="cursor-pointer py-2 text-sm">شرط کاربرد <span className="ms-2 text-xs text-muted-foreground">{conditionSummary || "برای همه دستگاه‌ها"}</span></summary><p className="text-xs leading-7 text-muted-foreground">انتخاب خالی یعنی بدون محدودیت. شرط‌های مختلف هم‌زمان بررسی می‌شوند؛ نبود اطلاعات کافی باعث N/A خودکار نمی‌شود.</p><div className="grid gap-3 md:grid-cols-2"><Multiple label="خانواده‌های محصول" values={item.condition.families} choices={families.map(f => ({ value: f, label: f }))} change={v => update({ ...item, condition: { ...item.condition, families: v } })}/><Multiple label="برندهای شاسی" values={item.condition.chassisBrands} choices={["SuperMicro", "Chenbro", "Gooxi"].map(v => ({ value: v, label: v }))} change={v => update({ ...item, condition: { ...item.condition, chassisBrands: v as Item["condition"]["chassisBrands"] } })}/><Multiple label="مدل‌های محصول" values={item.condition.productModelIds} choices={options.products.map(p => ({ value: p.id, label: p.partNumber }))} change={v => update({ ...item, condition: { ...item.condition, productModelIds: v } })}/><Multiple label="وجود مدل قطعه در دستگاه" values={item.condition.partModelIds} choices={options.parts.map(p => ({ value: p.id, label: `${p.partNumber} · ${p.name}` }))} change={v => update({ ...item, condition: { ...item.condition, partModelIds: v } })}/></div><Field label="مدل کنترلر شامل این عبارت‌ها باشد (با ویرگول جدا کنید)"><Input value={item.condition.controllerModels.join(", ")} onChange={e => update({ ...item, condition: { ...item.condition, controllerModels: e.target.value.split(",").map(s => s.trim()).filter(Boolean) } })}/></Field></details>
  </div>;
}
function References({ data, refresh }: { data: Options; refresh: () => Promise<void> }) {
  const [category, setCategory] = useState(""), [model, setModel] = useState(""), [values, setValues] = useState([{ key: "BIOS", label: "نسخه BIOS", value: "" }]), [reason, setReason] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const latest = data.references.find(r => r.partModelId === model);
  useEffect(() => { setValues(latest ? latest.values as unknown as typeof values : [{ key: "BIOS", label: "نسخه BIOS", value: "" }]); }, [latest]);
  return <form className="panel space-y-4 p-5" onSubmit={async e => { e.preventDefault(); setBusy(true); setError(""); try { await requestJson("/api/checklists/references", "POST", { partModelId: model, expectedLatestVersion: latest?.version ?? 0, values, reason }); await refresh(); setReason(""); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}><h2 className="text-xl font-bold">مراجع نسخه‌ها و مقادیر قطعات</h2><p className="text-sm leading-8">مقدار مرجع فقط برای مدل قطعه انتخاب‌شده ثبت می‌شود. فرم‌های قبلی مرجع ذخیره‌شده خود را نگه می‌دارند؛ تغییر خودکار در آن‌ها ایجاد نمی‌شود.</p>{error && <p role="alert" className="text-danger">{error}</p>}<fieldset disabled={busy} className="m-0 space-y-4 border-0 p-0"><Select label="دسته قطعه مرجع" value={category} onChange={v => { setCategory(v); setModel(""); }}><option value="">انتخاب دسته</option>{data.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select><Select label="مدل قطعه برای مرجع" value={model} onChange={setModel}><option value="">انتخاب مدل</option>{data.parts.filter(p => p.categoryId === category).map(p => <option key={p.id} value={p.id}>{p.partNumber} · {p.name}</option>)}</Select><p className="text-xs">نسخه فعلی مرجع: {persianDigits(latest?.version ?? 0)}</p>{values.map((v, i) => <div key={i} className="grid gap-3 rounded-xl border border-border p-3 md:grid-cols-3"><Field label={`کلید مرجع ${i + 1}`}><Input value={v.key} onChange={e => setValues(a => a.map((r, j) => i === j ? { ...r, key: e.target.value.toUpperCase() } : r))}/></Field><Field label={`نام مرجع ${i + 1}`}><Input value={v.label} onChange={e => setValues(a => a.map((r, j) => i === j ? { ...r, label: e.target.value } : r))}/></Field><Field label={`مقدار مرجع ${i + 1}`}><Input value={v.value} onChange={e => setValues(a => a.map((r, j) => i === j ? { ...r, value: e.target.value } : r))}/></Field><Button type="button" variant="ghost" onClick={() => setValues(a => a.filter((_, j) => i !== j))}>حذف مرجع</Button></div>)}<Button type="button" variant="outline" onClick={() => setValues(a => [...a, { key: "", label: "", value: "" }])}>افزودن مقدار مرجع</Button><Field label="دلیل تغییر مرجع"><textarea rows={3} value={reason} onChange={e => setReason(e.target.value)} className="rounded-xl border border-border bg-card p-3"/></Field><Button type="submit" disabled={!model || reason.trim().length < 3}>ثبت نسخه جدید مرجع</Button></fieldset></form>;
}
function ChecklistOrder({data,load}:{data:Options;load:()=>Promise<void>}){
  const templates=data.templates.filter((t,i,all)=>all.findIndex(v=>v.code===t.code&&v.scopeKey===t.scopeKey)===i);
  const [picked,pick]=useState("");
  const selected=templates.find(t=>t.code+"|"+t.scopeKey===picked)??templates[0];
  const [draft,setDraft]=useState<Sections|null>(null);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const drag=useRef<{section:number;index:number}|null>(null);
  const [over,setOver]=useState("");
  if(!selected)return <p>چک‌لیستی ثبت نشده است.</p>;
  const sections=draft??sectionsSchema.parse(selected.sections);
  function move(si:number,from:number,to:number){
    if(from===to||to<0||to>=sections[si].items.length)return;
    setMessage("");
    setDraft(sections.map((section,i)=>{
      if(si!==i)return section;
      const items=section.items.slice();
      const [moved]=items.splice(from,1);
      items.splice(to,0,moved);
      return {...section,items};
    }));
  }
  async function save(){
    if(!draft)return;
    setBusy(true);
    try{
      await requestJson("/api/checklists/templates","POST",{code:selected.code,scopeKey:selected.scopeKey,expectedLatestVersion:selected.version,title:selected.title,isSample:selected.isSample,sections:draft,reason:"تغییر ترتیب آیتم‌های چک‌لیست"});
      await load();setDraft(null);setMessage("ترتیب جدید ذخیره شد. چک‌لیست‌های قبلی حفظ شدند.");
    }catch(e){setMessage((e as Error).message)}finally{setBusy(false)}
  }
  return <section className="panel space-y-4 p-5">
    <Select label="انتخاب چک‌لیست" disabled={busy||!!draft} value={selected.code+"|"+selected.scopeKey} onChange={v=>{pick(v);setMessage("")}}>
      {templates.map(t=><option key={t.id} value={t.code+"|"+t.scopeKey}>{t.title} · {t.scopeKey==="DEFAULT"?"همه محصولات":data.products.find(p=>"MODEL:"+p.id===t.scopeKey)?.partNumber??t.scopeKey.replace("FAMILY:","")}</option>)}
    </Select>
    <p className="text-sm text-muted-foreground">برای جابه‌جایی، دستگیرهٔ کنار آیتم را بکشید یا از فلش‌ها استفاده کنید.</p>
    {sections.map((s,si)=><div key={s.id} className="space-y-2"><h3 className="font-bold">{s.title}</h3>
      {s.items.map((row,i)=><div key={row.id}
        className={"flex items-center gap-2 rounded-xl border p-2 text-sm "+(over===row.id?"border-primary bg-primary/5":"border-border")}
        onDragOver={e=>{if(!busy&&drag.current?.section===si){e.preventDefault();e.dataTransfer.dropEffect="move";setOver(row.id)}}}
        onDrop={e=>{e.preventDefault();if(!busy&&drag.current?.section===si)move(si,drag.current.index,i);drag.current=null;setOver("")}}>
        <span draggable={!busy} title="جابه‌جایی" className="cursor-grab p-2 text-muted-foreground active:cursor-grabbing"
          onDragStart={e=>{drag.current={section:si,index:i};e.dataTransfer.setData("text/plain",row.id);e.dataTransfer.effectAllowed="move"}}
          onDragEnd={()=>{drag.current=null;setOver("")}}><GripVertical size={18}/></span>
        <span className="flex-1">{persianDigits(i+1)}. {row.text}</span>
        {[-1,1].map(delta=><button type="button" className="rounded-lg p-2 hover:bg-muted disabled:opacity-30" key={delta} aria-label={(delta<0?"بالاتر بردن ":"پایین بردن ")+row.text} disabled={busy||i+delta<0||i+delta>=s.items.length} onClick={()=>move(si,i,i+delta)}>{delta<0?<ArrowUp size={16}/>:<ArrowDown size={16}/>}</button>)}
      </div>)}
    </div>)}
    <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-border bg-card py-3"><Button disabled={busy||!draft} onClick={save}>ذخیره ترتیب</Button><Button variant="outline" disabled={busy||!draft} onClick={()=>{setDraft(null);setMessage("")}}>انصراف</Button><span role="status" className="text-sm">{message}</span></div>
  </section>;
}
export function ChecklistEditor() {
  const [sorting,setSorting]=useState(false);
  const [tab, setTab] = useState<"edit" | "references" | "preview">("edit");
  const [previewModel, setPreviewModel] = useState("");
  const [data, setData] = useState<Options | null>(null), [code, setCode] = useState("HW_INSTALL"), [scope, setScope] = useState("DEFAULT"), [title, setTitle] = useState(""), [sample, setSample] = useState(false), [sections, setSections] = useState<Sections>([]), [reason, setReason] = useState(""), [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false); const generation = useRef(0);
  const load = useCallback(async () => { const v = ++generation.current; const value = await requestJson("/api/checklists/options"); if (v === generation.current) setData(value); }, []);
  useEffect(() => { let active = true; void load().catch(e => { if (active) setError((e as Error).message); }); return () => { active = false; generation.current++; }; }, [load]);
  const creating=!!data && !data.templates.some(t=>t.code===code);
  function newTemplate(){
    setCode("CUSTOM_"+crypto.getRandomValues(new Uint32Array(2)).join("_"));
    setScope("DEFAULT");
    setTab("edit");
    setError("");
    setNotice("");
  }
  const latest = data?.templates.find(t => t.code === code && t.scopeKey === scope);
  useEffect(() => { if (!data) return; const source = latest ?? data.templates.find(t => t.code === code && t.scopeKey === "DEFAULT"); setTitle(source?.title ?? ""); setSample(source?.isSample ?? false); setSections(source ? sectionsSchema.parse(source.sections) : [{ id: "section-1", title: "بررسی‌ها", items: [itemSchema.parse({ id: "item-1", text: "بررسی جدید", kind: "CHECK" })] }]); setReason(source?"":"ایجاد چک‌لیست تولید"); }, [data, code, creating ? "new" : scope, latest]);
  const item = (si: number, ii: number, value: Item) => setSections(a => a.map((s, i) => si === i ? { ...s, items: s.items.map((r, j) => ii === j ? value : r) } : s));
  if(data&&(data.reorderOnly||sorting))return <div className="space-y-4"><h1 className="text-2xl font-bold">ترتیب آیتم‌های چک‌لیست</h1>{!data.reorderOnly&&<Button variant="outline" onClick={()=>setSorting(false)}>بازگشت به تنظیمات</Button>}<ChecklistOrder data={data} load={load}/></div>;
  return <section className="min-w-0 space-y-5"><h1 className="text-2xl font-bold">مدیریت چک‌لیست‌ها و مراجع</h1>{error && <p role="alert" className="panel p-4 text-danger">{error}</p>}{notice && <Toast message={notice}/>}{data&&!creating&&<Button type="button" variant="outline" disabled={busy} onClick={()=>setSorting(true)}><GripVertical size={16}/>ترتیب آیتم‌ها</Button>}{data && <Button type="button" disabled={busy || creating} onClick={newTemplate}><Plus size={16}/>ایجاد چک‌لیست تولید</Button>}
    {!data && error && <Button onClick={()=>void load().catch(e=>setError(e.message))}>تلاش دوباره</Button>}{!data&&!error&&<LoadingState message="در حال دریافت قالب‌های چک‌لیست…"/>}{data && <><nav aria-label="بخش‌های تنظیمات چک‌لیست" className="atlas-section-nav">{([["edit", "ویرایش قالب"], ["references", "مراجع قطعات"], ["preview", "پیش‌نمایش مدل"]] as const).map(([id, label]) => <Button key={id} type="button" aria-pressed={tab === id} variant={tab === id ? "default" : "outline"} onClick={() => setTab(id)}>{label}</Button>)}</nav>{tab === "edit" && <form className="space-y-5" onSubmit={async e => { e.preventDefault(); setBusy(true); setError(""); setNotice(""); try {
      const blank=sections.flatMap(s=>s.items).find(i=>i.expectedVersion!==undefined && !i.expectedVersion.trim());
      if(blank) throw new Error("شماره نسخه مورد انتظار را وارد کنید یا گزینه نسخه را بردارید. آیتم "+blank.text);
      await requestJson("/api/checklists/templates", "POST", { code, scopeKey: scope, expectedLatestVersion: latest?.version ?? 0, title, isSample: sample, reason, sections }); await load(); setNotice("نسخه جدید قالب منتشر شد؛ چک‌لیست‌های دستگاه‌های قبلی تغییر نکردند."); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}><fieldset disabled={busy} className="m-0 min-w-0 space-y-5 border-0 p-0"><div className="panel space-y-3 p-5"><Select label="قالب چک‌لیست" value={code} onChange={setCode}>{[...new Map([...data.templates].reverse().map(t => [t.code, t.title])).entries()].map(([key, title]) => <option key={key} value={key}>{title}</option>)}{!data.templates.some(t => t.code === code) && <option value={code}>قالب جدید</option>}</Select><Select label="دامنه چک‌لیست" value={scope} onChange={setScope}><option value="DEFAULT">همه محصولات</option>{families.map(f => <option key={f} value={`FAMILY:${f}`}>خانواده {f}</option>)}{data.products.map(p => <option key={p.id} value={`MODEL:${p.id}`}>مدل {p.partNumber}</option>)}</Select><Field label="عنوان چک‌لیست"><Input required minLength={2} placeholder="نام چک‌لیست" value={title} onChange={e => setTitle(e.target.value)}/></Field><p className="text-xs">نسخه این دامنه: {persianDigits(latest?.version ?? 0)}</p><label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={sample} onChange={e => setSample(e.target.checked)}/>قالب نمونه است؛ برچسب نمونه در فرم و چاپ نمایش داده شود</label></div>
      {sections.map((section, si) => <section key={section.id} className="panel min-w-0 space-y-4 p-5"><Field label={`عنوان بخش ${si + 1}`}><Input value={section.title} onChange={e => setSections(a => a.map((s, i) => i === si ? { ...s, title: e.target.value } : s))}/></Field><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={!si} onClick={() => setSections(a => { const next = [...a]; [next[si - 1], next[si]] = [next[si], next[si - 1]]; return next; })}>بخش بالاتر</Button><Button type="button" variant="outline" disabled={si === sections.length - 1} onClick={() => setSections(a => { const next = [...a]; [next[si + 1], next[si]] = [next[si], next[si + 1]]; return next; })}>بخش پایین‌تر</Button><Button type="button" variant="ghost" onClick={() => setSections(a => a.filter((_, i) => si !== i))}>حذف بخش</Button></div>{section.items.map((r, ii) => <details key={r.id} open={creating || r.text==="بررسی جدید"} className="space-y-3 rounded-xl border border-border p-3"><summary className="cursor-pointer text-sm leading-8">{persianDigits(ii + 1)}. {r.text}</summary><ItemEditor item={r} options={data} update={v => item(si, ii, v)}/><div className="flex gap-2"><Button type="button" variant="outline" disabled={!ii} onClick={() => setSections(a => a.map((s, i) => { if (i !== si) return s; const items = [...s.items]; [items[ii - 1], items[ii]] = [items[ii], items[ii - 1]]; return { ...s, items }; }))}>آیتم بالاتر</Button><Button type="button" variant="outline" disabled={ii === section.items.length - 1} onClick={() => setSections(a => a.map((s, i) => { if (i !== si) return s; const items = [...s.items]; [items[ii + 1], items[ii]] = [items[ii], items[ii + 1]]; return { ...s, items }; }))}>آیتم پایین‌تر</Button><Button type="button" variant="ghost" onClick={() => setSections(a => a.map((s, i) => i === si ? { ...s, items: s.items.filter((_, j) => j !== ii) } : s))}>حذف آیتم</Button></div></details>)}<Button type="button" variant="outline" onClick={() => setSections(a => a.map((s, i) => i === si ? { ...s, items: [...s.items, itemSchema.parse({ id: `i-${Date.now()}`, text: "بررسی جدید", kind: "CHECK" })] } : s))}>افزودن آیتم</Button></section>)}<Button type="button" variant="outline" onClick={() => setSections(a => [...a, { id: `s-${Date.now()}`, title: "بخش جدید", items: [itemSchema.parse({ id: `i-${Date.now()}`, text: "بررسی جدید", kind: "CHECK" })] }])}>افزودن بخش</Button><Field label="دلیل انتشار قالب چک‌لیست"><textarea rows={3} value={reason} onChange={e => setReason(e.target.value)} className="rounded-xl border border-border bg-card p-3"/></Field><Button type="submit" disabled={reason.trim().length < 3}>انتشار نسخه چک‌لیست</Button></fieldset></form>}{tab === "references" && <References data={data} refresh={load}/>}{tab === "preview" && <section className="panel space-y-4 p-4"><h2 className="text-sm font-semibold">پیش‌نمایش قالب {title}</h2><Select label="مدل محصول در پیش‌نمایش" value={previewModel} onChange={setPreviewModel}><option value="">مدل را انتخاب کنید</option>{data.products.map(model => <option key={model.id} value={model.id}>{model.partNumber}</option>)}</Select>{data.products.filter(model => model.id === previewModel).map(model => <div key={model.id} className="space-y-4">{sections.map(section => <div key={section.id}><h3 className="mb-2 text-sm font-semibold">{section.title}</h3><ul className="divide-y divide-border">{section.items.map(item => {
    const status = applicability(item, { productModelId: model.id, family: model.family, chassisBrand: "", controllerModels: [], partModelIds: [] });
    return <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2 text-xs"><span className="flex items-center">{item.text}{item.help && <ChecklistHelp label={item.text} text={item.help}/>} {item.expectedVersion && <bdi>{item.expectedVersion}</bdi>}</span><span className="text-muted-foreground">{status === "NA" ? "خارج از دامنه مدل" : status === "UNKNOWN" ? "وابسته به قطعات دستگاه" : item.kind === "VALUE" ? item.valueLabel || "نیازمند ورود مقدار" : item.kind === "NOTE" ? "راهنما" : "قابل بررسی"}</span></li>;
  })}</ul></div>)}</div>)}</section>}</>}</section>;
}
