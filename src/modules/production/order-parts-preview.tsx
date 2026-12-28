"use client";
import { technicalSpec } from "@/modules/catalog/technical-spec";
import { LoadingState } from "@/components/ui/loading-state";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChevronDown } from "lucide-react";
import { requestJson } from "@/modules/auth/client";
import { persianDigits } from "@/lib/date";
import { SearchSelect } from "@/components/search-select";
import { Input } from "@/components/ui/input";
import type { CatalogData } from "@/modules/catalog/types";
import type { BomRowInput, BomSnapshotRow } from "@/modules/catalog/schemas";

export type PartsList = { id: string; productModelId: string; version: number; customized?:boolean; rows: BomSnapshotRow[] };
export function PartsTable({ rows, quantity }: { showAll?:boolean; rows: BomSnapshotRow[]; quantity: number }) {
  const head = <thead><tr className="border-b border-border text-muted-foreground">{["قطعه", "مدل / پارت‌نامبر", "تعداد در هر دستگاه", ...(quantity>1?["تعداد کل"]:[])].map(label => <th key={label} className="p-3 font-medium">{label}</th>)}</tr></thead>;
  const body = rows.map((row, index) => <tr key={index} className="border-b border-border last:border-0"><td className="p-3">{row.categoryName}</td><td className="p-3"><p><bdi>{technicalSpec(row) || "—"}</bdi>{row.partName && row.notes && row.notes!==row.partName && <small className="block text-muted-foreground"><bdi>{row.notes}</bdi></small>}</p><p className="mt-1 text-right text-xs text-muted-foreground">{row.partNumber && row.variable && !row.partModelId && "مرجع · "}<bdi>{row.partNumber || (row.variable ? "تعیین مدل هنگام تولید" : "—")}</bdi></p></td><td className="p-3">{persianDigits(row.quantity)}</td>{quantity>1 && <td className="p-3">{persianDigits(row.quantity * quantity)}</td>}</tr>);
  return <div className="overflow-x-auto"><table className="w-full text-right text-sm">{head}<tbody>{body}</tbody></table></div>;
}
export function OrderPartsPreview({ bomId, productId, quantity, customRows, onCustomize, onEditingChange }: { bomId: string; productId: string; quantity: number; customRows?: BomRowInput[]; onCustomize?: (rows: BomRowInput[] | undefined)=>void; onEditingChange?: (editing:boolean)=>void }) {
  const [editing,setEditing]=useState(false), [catalog,setCatalog]=useState<CatalogData | null>(null),[rows,setRows]=useState<BomRowInput[]>([]);
  const [data, setData] = useState<PartsList | null>(null), [error, setError] = useState(""), [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    setData(null); setError("");
    void requestJson(`/api/production/boms/${bomId}`).then((value: PartsList) => {
      if (current) { if (value.id !== bomId || value.productModelId !== productId) setError("لیست قطعات متعلق به مدل انتخاب‌شده نیست."); else setData(value); }
    }).catch(e => { if (current) setError((e as Error).message); });
    return () => { current = false; };
  }, [bomId, productId, retry]);
  useEffect(()=>{if(!editing || catalog)return;let current=true;void requestJson("/api/catalog").then((value:CatalogData)=>{if(current)setCatalog(value);}).catch(e=>{if(current)setError((e as Error).message);});return()=>{current=false;};},[editing,catalog,retry]);
  // Hide the previous snapshot immediately when model/version changes, before the effect runs.
  const selected = data?.id === bomId && data.productModelId === productId ? data : null;
  return <section className="min-w-0 rounded-xl border border-border bg-background/50 p-4" aria-label="لیست قطعات مدل انتخاب‌شده">
    <details key={bomId} open className="group"><summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-bold [&::-webkit-details-marker]:hidden"><span>لیست قطعات {selected ? `— LOM نسخه ${persianDigits(selected.version)}` : "مدل انتخاب‌شده"}</span><ChevronDown size={20} className="shrink-0 transition-transform group-open:rotate-180"/></summary><div className="pt-3">
      {selected && customRows && !editing && onCustomize && <Button type="button" variant="outline" onClick={()=>{setRows(customRows);setEditing(true);onEditingChange?.(true);}}>ویرایش شخصی‌سازی</Button>}
      {selected && onCustomize && <label className="my-3 flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={editing || !!customRows} onChange={e=>{if(!e.target.checked){setEditing(false);setError("");onEditingChange?.(false);onCustomize(undefined);return;}setRows(customRows ?? selected.rows);setEditing(true);onEditingChange?.(true);}}/>آیا نیاز به شخصی سازی دارد؟</label>}
    {error ? <p role="alert" className="text-sm text-danger">{error}<Button type="button" variant="outline" className="mr-3" onClick={() => setRetry(n => n + 1)}>تلاش دوباره</Button></p> : !selected ? <LoadingState message="در حال دریافت لیست قطعات…"/> : <>

      {editing ? <div className="space-y-4"><div className="overflow-x-auto"><table className="w-full text-right text-sm"><thead><tr><th className="p-3">قطعه</th><th className="p-3">مدل قطعه</th><th className="p-3">تعداد در هر دستگاه</th><th>عملیات</th></tr></thead><tbody>{rows.map((r,i)=><tr key={i} className="border-t border-border"><td className="p-3">{catalog?.categories.find(c=>c.id===r.categoryId)?.name ?? selected.rows.find(s=>s.categoryId===r.categoryId)?.categoryName}</td><td className="min-w-64 p-3"><SearchSelect label={"مدل قطعه "+(i+1)} value={r.partModelId ?? ""} onChange={id=>setRows(current=>current.map((row,j)=>j===i?{...row,partModelId:id || null,alternativeIds:[]}:row))} options={[...(r.variable?[{value:"",label:technicalSpec(r)||"انتخاب مدل",disabled:!!r.partModelId}]:[]),...(r.partModelId && !catalog?.parts.some(p=>p.active && p.id===r.partModelId && p.categoryId===r.categoryId)
                  ? selected.rows.filter(s=>s.partModelId===r.partModelId).slice(0,1).map(s=>({value:r.partModelId!,label:[s.partNumber,s.partName].filter(Boolean).join(" — ")||technicalSpec(s)||"مدل قبلی",disabled:true}))
                  : []),
                ...(catalog?.parts.filter(p=>p.active && p.categoryId===r.categoryId).map(p=>({value:p.id,label:p.partNumber+" — "+p.name})) ?? [])]}/></td><td className="min-w-32 p-3"><Input aria-label={"تعداد قطعه "+(i+1)} type="number" min={r.optional?0:1} max={10000} value={r.quantity} onChange={e=>setRows(current=>current.map((row,j)=>j===i?{...row,quantity:Number(e.target.value)}:row))}/></td><td><Button type="button" variant="ghost" onClick={()=>setRows(v=>v.filter((_,j)=>j!==i))}>حذف</Button></td></tr>)}</tbody></table></div>{catalog&&<SearchSelect label="افزودن قطعه جدید" value="" onChange={id=>{const part=catalog.parts.find(p=>p.id===id);if(part)setRows(v=>[...v,{categoryId:part.categoryId,partModelId:part.id,quantity:1,variable:false,optional:false,alternativeIds:[],notes:""}]);}} options={[{value:"",label:"انتخاب قطعه جدید"},...catalog.parts.filter(p=>p.active).map(p=>({value:p.id,label:`${p.partNumber} — ${p.name}`}))]}/>}<Button type="button" disabled={!rows.length||!catalog || rows.some(r=>(!r.variable && !r.partModelId) || !Number.isInteger(r.quantity) || r.quantity<(r.optional?0:1) || r.quantity>10000)} onClick={()=>{onCustomize?.(rows);onEditingChange?.(false);setEditing(false);}}>تأیید شخصی‌سازی LOM</Button><p className="text-xs leading-7 text-muted-foreground">تغییرات فقط برای دستگاه‌های این ردیف ذخیره می‌شود.</p></div> : <><PartsTable rows={customRows ? customRows.map(r=>({...r,categoryName:catalog?.categories.find(c=>c.id===r.categoryId)?.name??selected.rows.find(s=>s.categoryId===r.categoryId)?.categoryName??"قطعه",serialPolicy:"REQUIRED",requiresTest:false,partNumber:catalog?.parts.find(p=>p.id===r.partModelId)?.partNumber??selected.rows.find(s=>s.categoryId===r.categoryId && s.partModelId===r.partModelId)?.partNumber??"",partName:catalog?.parts.find(p=>p.id===r.partModelId)?.name??selected.rows.find(s=>s.categoryId===r.categoryId && s.partModelId===r.partModelId)?.partName??"",alternatives:[]})) : selected.rows} quantity={quantity}/></>}
    </>}
    </div></details></section>;
}
