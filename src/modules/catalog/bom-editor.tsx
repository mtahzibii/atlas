"use client";
import { technicalSpec } from "@/modules/catalog/technical-spec";
import { RemoveCatalog } from "./remove-catalog";
import { PaginatedTable } from "@/components/ui/pagination";
import { Toast } from "@/components/toast";
import { useRef, useState } from "react";
import { Plus, Copy, Save, Trash2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { jalaliDate, persianDigits } from "@/lib/date";
import { requestJson } from "@/modules/auth/client";
import { Field, Select, Check } from "./catalog-workspace";
import type { CatalogData, Bom } from "./types";
import type { BomRowInput } from "./schemas";

function changedRows(reference: BomRowInput[], candidate: BomRowInput[]) {
  const signature = (row: BomRowInput) => JSON.stringify([
    row.categoryId, row.partModelId, row.quantity, row.optional, row.variable,
    [...row.alternativeIds].sort(), row.notes,
  ]);
  const remaining = new Map<string, number>();
  for (const row of reference) {
    const key = signature(row);
    remaining.set(key, (remaining.get(key) ?? 0) + 1);
  }
  return candidate.flatMap((row, index) => {
    const key = signature(row);
    const count = remaining.get(key) ?? 0;
    if (!count) return [{ row, index }];
    remaining.set(key, count - 1);
    return [];
  });
}

export function BomEditor({ data, reload }: { data: CatalogData; reload: () => Promise<void> }) {
  const [productId, setProductId] = useState("");
  const [versionId, setVersionId] = useState("");
  const [editing, setEditing] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [rows, setRows] = useState<BomRowInput[]>([]), [reason, setReason] = useState("");
  const [sourceId, setSourceId] = useState<string | null>(null), [expectedVersion, setExpectedVersion] = useState(0);
  const versions = data.boms.filter(b => b.productModelId === productId);
  const standard = versions.find(b => !b.customerId && !b.orderReference);
  const viewed = versions.find(b => b.id === versionId) ?? standard ?? versions[0];
  const [creatingFirst,setCreatingFirst]=useState(false);
  const candidates=creatingFirst && data.unconfigured?.length?data.unconfigured:data.products;
  const product = candidates.find(p => p.id === productId);
  function newRow(): BomRowInput { return { categoryId: "", partModelId: null, quantity: 1, optional: false, variable: false, alternativeIds: [], notes: "" }; }
  const [baseline, setBaseline] = useState<BomRowInput[]>([]);
  const addedRows = changedRows(baseline, rows);
  const removedRows = changedRows(rows, baseline);
  function begin(source?: Bom) {
    setSourceId(source?.id ?? null); setExpectedVersion(data.latestVersions?.[productId] ?? versions[0]?.version ?? 0);
    const sourceRows = source ? source.rows.map(r => ({ categoryId: r.categoryId, partModelId: r.partModelId, quantity: r.quantity, optional: r.optional, variable: r.variable, alternativeIds: [...r.alternativeIds], notes: r.notes })) : [];
    setBaseline(sourceRows);
    setRows(sourceRows.length ? sourceRows : [newRow()]);
    setReason(""); setMode(null); setEditing(true); setError(""); setNotice("");
  }
  function change(index: number, values: Partial<BomRowInput>) { setRows(current => current.map((row, i) => i === index ? { ...row, ...values } : row)); }
  const cell = "p-3 align-top";
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode,setMode] = useState<"new"|"update"|null>(null);
  const source = versions.find(v=>v.id===sourceId);
  const unchanged = !!sourceId && !addedRows.length && !removedRows.length;
  async function publish() {
    if (!mode || busy || reason.trim().length<3) return;
    setBusy(true); setError("");
    try {
      const result = await requestJson("/api/catalog/boms", "POST", {
        productModelId:productId, expectedLatestVersion:expectedVersion, derivedFromId:sourceId,
        publication:mode, reason, rows
      });
      dialog.current?.close();
      await reload();
      setCreatingFirst(false); setVersionId(result.id); setEditing(false);
      setNotice("نسخه " + persianDigits(result.version) + (mode==="update" ? " به‌روزرسانی شد." : " منتشر شد."));
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <div className="space-y-5">
    {data.canManage && !editing && !!data.unconfigured?.length && <button type="button" className="text-sm font-medium text-primary" onClick={()=>{setCreatingFirst(!creatingFirst);setProductId("");setVersionId("");setNotice("");setError("");}}>{creatingFirst?"بازگشت به محصولات دارای LOM":"تعریف اولین LOM برای محصول جدید"}</button>}
    <div className="panel grid gap-4 p-5 md:grid-cols-2"><Select label="مدل محصول" value={productId} disabled={editing} onChange={id => { setProductId(id); setVersionId(""); setError(""); setNotice(""); }}><option value="">انتخاب محصول</option>{candidates.map(p => <option key={p.id} value={p.id}>{p.partNumber} — {p.name}</option>)}</Select>{!!versions.length && <Select label="نسخه استاندارد LOM" disabled={editing || !versions.length} value={viewed?.id ?? ""} onChange={setVersionId}><option value="">انتخاب نسخه</option>{versions.map(b => <option key={b.id} value={b.id}>نسخه {persianDigits(b.version)} — {jalaliDate(b.createdAt)}</option>)}</Select>}</div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-danger">{error}</p>}
    {notice && <Toast message={notice}/>}
    {editing ? <form className="panel space-y-5 p-5" onSubmit={async e => {
      e.preventDefault();
      const incomplete = rows.findIndex(row => !row.categoryId || (!row.variable && !row.partModelId));
      if (incomplete >= 0) {
        setError("دسته و مدل قطعه را در ردیف " + persianDigits(incomplete + 1) + " مشخص کنید.");
        document.getElementById("lom-row-" + incomplete)?.scrollIntoView({block:"center"});
        return;
      }
      setError(""); setMode(sourceId ? null : "new"); dialog.current?.showModal();
    }}>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-primary/5 p-4">
        <h2 className="text-lg font-bold">{sourceId ? "ویرایش نسخه استاندارد" : "ایجاد LOM"} · <bdi>{product?.partNumber}</bdi></h2>
        <span className="text-sm text-muted-foreground">{persianDigits(rows.length)} ردیف · {persianDigits(rows.reduce((sum,row) => sum + row.quantity,0))} قطعه</span>
      </div>
      <p className="text-sm text-muted-foreground">{source ? "نسخه " + persianDigits(source.version) + " را ویرایش کنید. هنگام ذخیره می‌توانید شماره نسخه را حفظ کنید یا نسخه جدیدی منتشر کنید." : "برای هر مدل قطعه یک ردیف اضافه کنید."}</p>
      <div className="space-y-4">{rows.map((row, index) => {
        const parts = data.parts.filter(p => p.categoryId === row.categoryId && p.active);
        const allowedIds = row.partModelId ? data.alternatives.filter(a => a.fromId === row.partModelId || a.toId === row.partModelId).map(a => a.fromId === row.partModelId ? a.toId : a.fromId) : parts.map(p => p.id);
        return <fieldset id={"lom-row-"+index} disabled={busy} key={index} className="min-w-0 rounded-xl border border-border bg-muted/20 p-4 focus-within:border-primary"><legend className="px-2 text-sm font-bold">ردیف {persianDigits(index + 1)}</legend><div className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_7rem]">
          <Select label="دسته" value={row.categoryId} onChange={v => change(index, { categoryId: v, partModelId: null, variable:false, alternativeIds: [] })}><option value="">انتخاب دسته</option>{data.categories.filter(c => c.active).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          <Select label="مدل قطعه" disabled={!row.categoryId} value={row.partModelId ?? ""} onChange={v => change(index, { partModelId: v || null, alternativeIds: [] })}><option value="">{row.variable ? technicalSpec(row) || "انتخاب مدل قطعه" : !row.categoryId ? "ابتدا دسته را انتخاب کنید" : parts.length ? "انتخاب مدل قطعه" : "این دسته قطعهٔ فعال ندارد"}</option>{parts.map(p => <option key={p.id} value={p.id}>{p.partNumber} — {p.name}</option>)}</Select>
          <Field label="تعداد"><Input type="number" min={row.optional ? 0 : 1} max={10000} required value={row.quantity} onChange={e => change(index, { quantity: Number(e.target.value) })}/></Field>
        </div><div className="mt-3 flex flex-wrap items-center gap-x-6"><Check label="انتخاب هنگام تولید" checked={row.variable} onChange={v => change(index, { variable: v })}/><Check label="ردیف اختیاری" checked={row.optional} onChange={v => change(index, { optional: v })}/><Button type="button" variant="ghost" aria-label={`حذف ردیف ${index + 1}`} onClick={() => setRows(current => current.filter((_, i) => i !== index))}><Trash2 size={17}/>حذف</Button></div>
        {(!row.categoryId || (!row.partModelId && !row.variable)) && <p className="mb-2 text-xs text-muted-foreground">{!row.categoryId ? "دستهٔ قطعه را انتخاب کنید." : "مدل را انتخاب کنید یا تعیین آن را به زمان تولید بسپارید."}</p>}
        <details className="text-sm"><summary className="cursor-pointer py-2 text-primary">یادداشت و جایگزین‌ها ({persianDigits(row.alternativeIds.length)})</summary><Field label="توضیح ردیف"><Input value={row.notes} onChange={e => change(index, { notes: e.target.value })}/></Field>
        <details className="mt-3 text-sm"><summary className="cursor-pointer py-2">جایگزین‌های مجاز این ردیف ({persianDigits(row.alternativeIds.length)})</summary>{parts.filter(p => p.id !== row.partModelId && allowedIds.includes(p.id)).map(p => <Check key={p.id} label={`${p.partNumber} — ${p.name}`} checked={row.alternativeIds.includes(p.id)} onChange={v => change(index, { alternativeIds: v ? [...row.alternativeIds, p.id] : row.alternativeIds.filter(id => id !== p.id) })}/>)}<p className="mt-2 text-xs text-muted-foreground">برای قطعه ثابت، ابتدا ارتباط جایگزین را در کاتالوگ قطعه تعریف کنید.</p></details></details></fieldset>;
      })}</div>
      <Button type="button" variant="outline" disabled={rows.length >= 300} onClick={() => {setRows(current => [...current, newRow()]);requestAnimationFrame(()=>document.getElementById("lom-row-"+rows.length)?.scrollIntoView({block:"center"}));}}><Plus size={17}/>افزودن ردیف</Button>
      {sourceId && <section className="space-y-2 rounded-lg border border-border p-3">
        <h3 className="text-sm font-semibold">تفاوت با نسخه مبنا</h3>
        <p className="text-xs text-muted-foreground">{persianDigits(addedRows.length)} ردیف تازه یا ویرایش‌شده · {persianDigits(removedRows.length)} ردیف حذف‌شده یا جایگزین‌شده · {persianDigits(rows.reduce((sum, row) => sum + row.quantity, 0))} جایگاه قطعه در نسخه جدید</p>
        {([{ title: "ردیف‌ها پس از ویرایش", changes: addedRows }, { title: "ردیف‌ها در نسخه مبنا", changes: removedRows }]).filter(group => group.changes.length).map(group =>
          <details key={group.title} className="text-sm">
            <summary className="cursor-pointer py-1">{group.title}</summary>
            <ul className="max-h-60 space-y-2 overflow-auto text-xs leading-6">
              {group.changes.map(({ row, index }) => <li key={index} className="rounded-md bg-muted/40 p-2">
                ردیف {persianDigits(index + 1)} · {data.categories.find(category => category.id === row.categoryId)?.name ?? "دسته انتخاب نشده"} ·{" "}
                <bdi>{row.partModelId ? data.parts.find(part => part.id === row.partModelId)?.partNumber ?? row.partModelId : "بدون قطعه پیش‌فرض"}</bdi> · تعداد {persianDigits(row.quantity)} · {row.variable ? "متغیر" : "ثابت"} · {row.optional ? "اختیاری" : "الزامی"}
                {row.alternativeIds.length > 0 && <span> · جایگزین‌ها <bdi>{row.alternativeIds.map(id => data.parts.find(part => part.id === id)?.partNumber ?? id).join("، ")}</bdi></span>}
                {row.notes && <p className="break-words">{row.notes}</p>}
              </li>)}
            </ul>
          </details>
        )}
      </section>}

      <div className="flex flex-wrap gap-3 border-t border-border pt-4"><Button disabled={busy || unchanged || !rows.length || rows.some(row => !row.categoryId || (!row.variable && !row.partModelId))} type="submit"><Save size={17}/>{sourceId ? "بررسی و ذخیره تغییرات" : "ادامه و انتشار"}</Button><Button disabled={busy} type="button" variant="outline" onClick={() => setEditing(false)}>انصراف</Button></div>
    </form> : <div className="panel p-5">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-bold">{product?.partNumber ?? "مدل محصول را انتخاب کنید"}{viewed && ` — نسخه ${persianDigits(viewed.version)}`}</h2>{viewed && <p className="mt-2 text-sm text-muted-foreground">{persianDigits(viewed.rows.length)} ردیف · {jalaliDate(viewed.createdAt)} · {viewed.reason}</p>}</div>{data.canManage && product?.active && <Button variant={viewed?"outline":"default"} disabled={!data.categories.some(c => c.active)} onClick={() => begin()}><Plus size={17}/>{viewed?"شروع از ابتدا":"ایجاد LOM"}</Button>}</div>
      <div className="mb-4 flex items-center gap-2">{viewed && data.canManage && product?.active && <Button onClick={() => begin(viewed)}><Pencil size={16}/>ویرایش این نسخه</Button>}{viewed && data.canDelete && <RemoveCatalog key={viewed.id} kind="boms" name={"نسخه "+viewed.version} id={viewed.id} reload={async()=>{setVersionId("");setNotice("");await reload();}}/>}</div>
      {product && !data.categories.some(c => c.active) && <p className="text-sm">برای ایجاد LOM ابتدا یک دستهٔ قطعه فعال کنید.</p>}
      {viewed ? <><div className="overflow-x-auto"><PaginatedTable showAll key={viewed.id} className="w-full text-right text-sm" head={<thead><tr className="border-b border-border text-muted-foreground">{["دسته / قطعه", "پارت‌نامبر", "تعداد", "نوع ردیف", "توضیح"].map(h => <th key={h} className={cell}>{h}</th>)}</tr></thead>} rows={viewed.rows.map((r, i) => <tr key={i} className="border-b border-border"><td className={cell}>{r.categoryName}<p className="mt-1 text-xs text-muted-foreground"><bdi>{technicalSpec(r) || "انتخاب هنگام تولید"}</bdi></p></td><td dir="ltr" className={cell}>{r.partNumber || "—"}</td><td className={cell}>{persianDigits(r.quantity)}</td><td className={cell}>{r.variable ? "متغیر" : "ثابت"}{r.optional && " / اختیاری"}</td><td className={`${cell} max-w-xs`}>{r.partName ? <bdi>{r.notes}</bdi> : "—"}</td></tr>)} /></div></> : <p className="py-12 text-center text-sm leading-8 text-muted-foreground">{product ? "فاقد LOM" : "برای مشاهدهٔ قطعات و نسخه‌ها، ابتدا یک محصول انتخاب کنید."}</p>}
    </div>}
    <dialog ref={dialog} dir="rtl" aria-labelledby="bom-publish-title"
      onCancel={e=>{if(busy)e.preventDefault();else setError("");}}
      className="m-auto w-[min(94vw,30rem)] rounded-2xl bg-card text-foreground shadow-xl backdrop:bg-slate-950/35">
      <form className="space-y-4 p-5" onSubmit={e=>{e.preventDefault();void publish();}}>
        <h2 id="bom-publish-title" className="text-base font-bold">{source?"تغییرات چگونه ذخیره شوند؟":"انتشار نسخه " + persianDigits(expectedVersion+1)}</h2>
        <p className="text-sm text-muted-foreground"><bdi>{product?.partNumber}</bdi> · {persianDigits(rows.length)} ردیف · {persianDigits(rows.reduce((n,r)=>n+r.quantity,0))} قطعه</p>
        {source && <fieldset className="grid gap-2" disabled={busy}>
          <legend className="sr-only">روش ذخیره</legend>
          {(["update","new"] as const).map(value=>
            <label key={value} className={"flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors hover:border-primary/60 "+(mode===value?"border-primary bg-primary/5":"border-border")}>
              <input type="radio" name="publication" required checked={mode===value} onChange={()=>setMode(value)} className="mt-1 accent-primary"/>
              <span className="flex-1 text-sm font-medium">{value==="update"?"به‌روزرسانی نسخه "+persianDigits(source.version):"انتشار نسخه "+persianDigits(expectedVersion+1)}
                <span className="mt-1 block text-xs font-normal leading-6 text-muted-foreground">{value==="update"?"شماره نسخه ثابت می‌ماند و فهرست آن برای انتخاب‌های بعدی تغییر می‌کند.":"نسخه فعلی هم بدون تغییر در فهرست قابل انتخاب می‌ماند."}</span>
              </span>{value==="update"?<Pencil size={16}/>:<Copy size={16}/>}
            </label>)}
          <p className="text-xs leading-6 text-muted-foreground">در هر دو حالت، قطعات دستگاه‌های قبلی تغییری نمی‌کنند.</p>
        </fieldset>}
        <Field label="دلیل تغییر"><textarea required minLength={3} maxLength={3000} placeholder="مثلاً افزایش تعداد دیسک‌ها" disabled={busy} className="min-h-20 w-full rounded-lg border border-border bg-card p-3 text-sm" value={reason} onChange={e=>setReason(e.target.value)}/></Field>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy||!mode||reason.trim().length<3}>{busy?"در حال ثبت…":mode==="update"?"به‌روزرسانی نسخه "+persianDigits(source?.version??0):mode==="new"?"انتشار نسخه "+persianDigits(expectedVersion+1):"ثبت تغییرات"}</Button>
          <Button type="button" disabled={busy} variant="outline" onClick={()=>{dialog.current?.close();setError("");}}>بازگشت به ویرایش</Button>
        </div>
      </form>
    </dialog>
  </div>;
}
