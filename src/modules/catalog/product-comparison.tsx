"use client";

import { VersionComparison } from "./version-comparison-panel";
import { useMemo, useState } from "react";
import { ArrowRight, Columns3, FileSpreadsheet } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { persianDigits } from "@/lib/date";
import { Select } from "@/modules/tested-parts/controls";
import { mainColumns, productMatrix, differingColumns, columnTitle, missingVersion, noDifferences } from "./product-matrix";
import type { CatalogData } from "./types";

export function ProductComparison({data}:{data:CatalogData}) {
  const editions = useMemo(()=>Array.from(new Set(data.boms.map(b=>b.version))).sort((a,b)=>b-a),[data.boms]);
  const [edition,setEdition]=useState(editions.includes(2)?"2":"");
  const [query,setQuery]=useState("");
  const [family,setFamily]=useState("");
  const [ids,setIds]=useState<string[]>([]);
  const [single,setSingle]=useState(false);
  const [compare,setCompare]=useState(false);
  const [diff,setDiff]=useState(false);
  const [expand,setExpand]=useState(false);
  const [overrides,setOverrides]=useState<Record<string,string>>({});
  const [exporting,setExporting]=useState(false);
  const [error,setError]=useState("");
  const versions=useMemo(()=>{
    const map=new Map<string,number[]>();
    for(const b of data.boms){
      if(b.customerId||b.orderReference)continue;
      const list=map.get(b.productModelId)??[];
      list.push(b.version);
      map.set(b.productModelId,list);
    }
    return map;
  },[data.boms]);
  const matrix=useMemo(()=>productMatrix(data.products,data.boms,edition,overrides),[data.products,data.boms,edition,overrides]);
  const words=query.toLowerCase().trim().split(/\s+/);
  const rows=matrix.filter(r=>compare?ids.includes(r.product.id):
    (!family || r.product.family===family) && words.every(w=>r.search.includes(w)));
  const extra=Array.from(new Set(rows.flatMap(r=>Array.from(r.cells.keys())))).filter(k=>!mainColumns.includes(k));
  const all=[...mainColumns,...extra];
  const differences=compare?differingColumns(rows,all):[];
  const columns=compare && diff ? differences : expand || compare ? all : mainColumns;
  const exportRows=ids.length ? rows.filter(r=>ids.includes(r.product.id)) : rows;
  async function download(){
    setExporting(true);setError("");
    try {
      const {matrixExcel}=await import("./matrix-excel");
      const bytes=await matrixExcel(exportRows,columns,differences,edition);
      const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
      const link=document.createElement("a");
      link.href=url;
      link.download="Atlas-LOM-Comparison-"+new Date().toISOString().slice(0,10)+".xlsx";
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    } catch {setError("ساخت فایل اکسل انجام نشد. دوباره تلاش کنید.");}
    finally {setExporting(false);}
  }
  function toggle(id:string){
    if(ids.includes(id)){
      setOverrides(current=>{const next={...current};delete next[id];return next;});
      setIds(ids.filter(v=>v!==id));
      if(ids.length<=2){setCompare(false);setDiff(false);}
    } else setIds([...ids,id]);
  }
  const target=ids.length===1 ? matrix.find(r=>r.product.id===ids[0]) : undefined;
  const choices=target?data.boms.filter(b=>b.productModelId===target.product.id&&!b.customerId&&!b.orderReference):[];
  if(single && target && choices.length>=2)return <VersionComparison pn={target.product.partNumber} versions={choices} current={target.bom?.version} back={()=>setSingle(false)}/>;
  return <section className="panel min-w-0 space-y-4 p-4 md:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 font-bold"><Columns3 size={18} className="text-primary"/>مقایسه مشخصات محصولات
        <span className="rounded-md bg-primary/10 px-2 py-1 text-xs text-primary">{persianDigits(rows.length)} مدل</span>
      </h2>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        {compare ? <>
          <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="accent-primary" checked={diff} onChange={e=>setDiff(e.target.checked)}/>فقط تفاوت‌ها</label>
          <Button variant="outline" onClick={()=>{setCompare(false);setDiff(false)}}><ArrowRight size={15}/>بازگشت به فهرست</Button>
        </> : <>
          {ids.length>0 && <Button variant="ghost" onClick={()=>{setIds([]);setOverrides({})}}>پاک کردن انتخاب‌ها</Button>}
          {target && choices.length>=2 ?
            <Button onClick={()=>setSingle(true)}>مقایسه نسخه‌های <bdi>{target.product.partNumber}</bdi></Button> :
            <Button disabled={ids.length<2} onClick={()=>setCompare(true)}>مقایسه انتخاب‌ها ({persianDigits(ids.length)})</Button>}
        </>}
        <Button variant="export" disabled={exporting||!exportRows.length} onClick={download}>
          <FileSpreadsheet size={16}/>{exporting?"در حال ساخت…":"خروجی اکسل ("+persianDigits(exportRows.length)+")"}
        </Button>
      </div>
    </div>
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    <div className="flex flex-wrap items-end gap-3 text-sm">
      {!compare && <>
        <label className="grid min-w-0 flex-[2_1_16rem] gap-2">جستجو در مدل‌ها و قطعات
          <Input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="پارت‌نامبر، مدل یا مشخصات قطعه"/>
        </label>
        <div className="min-w-0 flex-[1_1_11rem]"><Select label="خانواده محصول" value={family} onChange={setFamily}>
          <option value="">همه خانواده‌ها</option>
          {Array.from(new Set(matrix.map(r=>r.product.family))).sort().map(f=><option key={f} value={f}>{f}</option>)}
        </Select></div>
      </>}
      <div className="min-w-0 flex-[1_1_12rem] sm:max-w-64"><Select label="نسخه پیش‌فرض LOM" value={edition} onChange={setEdition}>
        <option value="">آخرین نسخه هر مدل</option>
        {editions.map(v=><option key={v} value={String(v)}>نسخه {persianDigits(v)}</option>)}
      </Select></div>
      {!!Object.keys(overrides).length && <Button variant="ghost" onClick={()=>setOverrides({})}>بازنشانی نسخه‌ها</Button>}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <p>{compare?"نسخه هر مدل را زیر پارت‌نامبر آن انتخاب کنید. ستون‌های متفاوت آبی هستند.":target&&choices.length<2?"برای این مدل دو نسخه فعال وجود ندارد. برای مقایسه با محصول دیگر، مدل دوم را انتخاب کنید.":"برای مقایسه نسخه‌ها یک مدل و برای مقایسه محصولات چند مدل را انتخاب کنید."}</p>
      {!compare && extra.length>0 && <button type="button" className="cursor-pointer py-1 font-medium text-primary" aria-expanded={expand} onClick={()=>setExpand(!expand)}>{expand?"نمایش ستون‌های اصلی":"نمایش سایر قطعات ("+persianDigits(extra.length)+")"}</button>}
    </div>
    {!rows.length ? <p className="py-12 text-center text-sm">مدلی با این مشخصات پیدا نشد.</p> :
    <div role="region" aria-label="جدول مقایسه محصولات" tabIndex={0} className="max-h-[62vh] overflow-auto rounded-xl border border-border">
      <table className="w-full border-separate border-spacing-0 text-right text-xs leading-6">
        <thead><tr>
          <th scope="col" className="sticky start-0 top-0 z-30 min-w-44 border-b border-e border-border bg-muted p-3 text-foreground">پارت‌نامبر محصول</th>
          {columns.map(k=><th key={k} scope="col" className={"sticky top-0 z-10 min-w-36 border-b border-border p-3 text-center "+(differences.includes(k)?"bg-blue-100 text-blue-900":"bg-muted text-foreground")}><bdi>{columnTitle(k)}</bdi></th>)}
          {!columns.length && <th className="p-3 text-center">{noDifferences}</th>}
        </tr></thead>
        <tbody>{rows.map(({product:p,bom,cells},i)=>{
          const selected=ids.includes(p.id);
          return <tr key={p.id} className="group">
            <th scope="row" className={"sticky start-0 z-10 border-b border-e border-border p-3 text-right group-hover:bg-blue-50 dark:bg-slate-800 "+(selected?"bg-blue-50 dark:bg-slate-800":"bg-card")}>
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" className="size-4 accent-primary" aria-label={"انتخاب "+p.partNumber} checked={selected} onChange={()=>toggle(p.id)}/>
                <span><bdi dir="ltr" className="block whitespace-nowrap text-sm font-bold text-primary" title={p.name}>{p.partNumber}</bdi>
                <span className="block font-normal text-muted-foreground"><bdi>{p.family}</bdi> · {bom?"نسخه "+persianDigits(bom.version):"فاقد نسخه"}{!p.active&&" · غیرفعال"}</span></span>
              </label>
              {selected && !!versions.get(p.id)?.length && <div className="mt-1.5 w-40 text-xs font-normal">
                <Select hideLabel label={"نسخه "+p.partNumber} value={overrides[p.id]??""}
                  onChange={value=>setOverrides(current=>{
                    const next={...current};
                    if(value)next[p.id]=value;else delete next[p.id];
                    return next;
                  })}>
                  <option value="">پیش‌فرض</option>
                  {versions.get(p.id)?.map(v=><option key={v} value={String(v)}>نسخه {persianDigits(v)}</option>)}
                </Select>
              </div>}
            </th>
            {!bom || !columns.length ? <td colSpan={Math.max(1,columns.length)} className="border-b border-border p-3 text-muted-foreground">{bom?"—":missingVersion(edition)}</td> :
              columns.map(k=><td key={k} className={"border-b border-border px-3 py-2 text-center group-hover:bg-primary/5 "+(differences.includes(k)?"bg-primary/5":i%2?"bg-muted/50":"bg-card")}>
                {cells.get(k)?.map((value,j)=><bdi key={j} dir="ltr" className="mx-auto block w-max max-w-48 break-words py-0.5">{value}</bdi>)??<span className="text-slate-400">—</span>}
              </td>)}
          </tr>;
        })}</tbody>
      </table>
    </div>}
  </section>;
}
