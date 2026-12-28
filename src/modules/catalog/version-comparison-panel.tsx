"use client";
import {useState} from "react";
import {ArrowRight,FileSpreadsheet} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Select} from "@/modules/tested-parts/controls";
import {persianDigits} from "@/lib/date";
import {compareComponents,comparisonValues} from "./version-comparison";
import type {Bom} from "./types";

const colors={
  added:"bg-emerald-50 text-emerald-800",removed:"bg-rose-50 text-rose-800",
  quantity:"bg-amber-50 text-amber-900",model:"bg-blue-50 text-blue-800",
  both:"bg-indigo-50 text-indigo-800",details:"bg-sky-50 text-sky-800",same:"text-muted-foreground"
};

export function VersionComparison({pn,versions,current,back}:{pn:string;versions:Bom[];current?:number;back:()=>void}){
  const options=versions.map(b=>b.version).sort((a,b)=>a-b);
  const primary=current??options[options.length-1];
  const other=options.filter(v=>v<primary).pop()??options.find(v=>v!==primary)!;
  const [left,setLeft]=useState(Math.min(primary,other));
  const [right,setRight]=useState(Math.max(primary,other));
  const [onlyChanges,setOnlyChanges]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const first=versions.find(v=>v.version===left);
  const second=versions.find(v=>v.version===right);
  const rows=compareComponents(first?.rows??[],second?.rows??[]);
  const changes=rows.filter(r=>r.change!=="same");
  const visible=onlyChanges?changes:rows;
  const headers=["آیتم",...([left,right].flatMap(v=>["مدل و پارت‌نامبر · نسخه "+persianDigits(v),"تعداد · نسخه "+persianDigits(v)])),"تغییر"];
  async function download(){
    setBusy(true);setError("");
    try{
      const {Workbook}=await import("exceljs");
      const book=new Workbook();
      const sheet=book.addWorksheet("LOM",{views:[{rightToLeft:true,state:"frozen",xSplit:1,ySplit:1}]});
      sheet.columns=[25,48,20,48,20,28].map(width=>({width}));
      sheet.addRows([headers,...visible.map(comparisonValues)]);
      sheet.autoFilter="A1:F"+sheet.rowCount;
      sheet.eachRow((row,n)=>{
        row.height=n===1?38:64;
        row.eachCell(cell=>{
          cell.font={name:"Vazirmatn",size:12,bold:n===1,color:{argb:n===1?"FFFFFFFF":"FF18365A"}};
          cell.fill={type:"pattern",pattern:"solid",fgColor:{argb:n===1?"FF235985":visible[n-2].change==="same"?"FFFFFFFF":"FFEAF4FF"}};
          cell.alignment={horizontal:"center",vertical:"middle",wrapText:true};
          if(n>1)row.height=Math.min(409,Math.max(row.height,24*cell.text.split("\n").reduce((k,v)=>k+Math.max(1,Math.ceil(v.length/34)),0)+8));
        });
      });
      const link=document.createElement("a");
      link.download=pn+"-LOM-v"+left+"-v"+right+".xlsx";
      const url=URL.createObjectURL(new Blob([new Uint8Array(await book.xlsx.writeBuffer())],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
      link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    }catch{setError("ساخت فایل اکسل انجام نشد. دوباره تلاش کنید.");}
    finally{setBusy(false);}
  }
  function picker(label:string,value:number,set:(n:number)=>void){
    return <div className="min-w-0 flex-1 sm:max-w-56"><Select label={label} value={String(value)} onChange={v=>{
      if(+v===left||+v===right){
        if(+v!==value){setLeft(right);setRight(left);}
      }else set(+v);
    }}>{options.map(v=><option key={v} value={String(v)}>نسخه {persianDigits(v)}</option>)}</Select></div>;
  }
  return <section className="panel min-w-0 space-y-4 p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-bold">مقایسه نسخه‌های <bdi className="text-primary">{pn}</bdi></h2>
      <div className="flex items-center gap-2">
        <Button variant="export" disabled={busy||!visible.length} onClick={download}><FileSpreadsheet size={16}/>خروجی اکسل</Button>
        <Button variant="outline" onClick={back}><ArrowRight size={15}/>بازگشت به فهرست</Button>
      </div>
    </div>
    <div className="flex flex-wrap items-end gap-3 text-sm">
      {picker("نسخه مبنا",left,setLeft)}{picker("نسخه مقایسه",right,setRight)}
      <label className="flex cursor-pointer items-center gap-2 py-2"><input className="accent-primary" type="checkbox" checked={onlyChanges} onChange={e=>setOnlyChanges(e.target.checked)}/>فقط تفاوت‌ها</label>
      <span className="ms-auto py-2 text-xs text-muted-foreground">{persianDigits(changes.length)} ردیف متفاوت از {persianDigits(rows.length)} ردیف</span>
    </div>
    {error&&<p role="alert" className="text-danger">{error}</p>}
    {!visible.length?<p className="py-10 text-center text-sm">تفاوتی در قطعات این دو نسخه وجود ندارد.</p>:
    <div className="max-h-[62vh] overflow-auto rounded-xl border border-border">
      <table className="w-full border-separate border-spacing-0 text-center text-sm">
        <thead><tr>{headers.map((title,i)=><th key={title} scope="col" className={"sticky top-0 z-10 whitespace-nowrap p-3 "+(!i?"start-0 z-20 ":"")+(i===3||i===4?"bg-blue-100 text-blue-900":"bg-muted")}>{title}</th>)}</tr></thead>
        <tbody>{visible.map((row,i)=>{
          const [name,a,qa,b,qb,status]=comparisonValues(row);
          const changed=qa!==qb;
          return <tr key={i} className="group">
            <th scope="row" className="sticky start-0 border-b border-border bg-card p-3 text-start"><bdi>{name}</bdi></th>
            {[a,qa,b,qb].map((v,j)=><td key={j} className={"border-b border-border p-3 "+(j>=2?"bg-primary/5 ":"")+(j%2?"tabular-nums":"min-w-48 whitespace-pre-line break-words")}>
              <bdi className={j%2&&changed?"font-bold text-primary":""}>{typeof v==="number"?persianDigits(v):v}</bdi>
            </td>)}
            <td className="border-b border-border p-3"><span className={"inline-block whitespace-nowrap rounded-md px-2 py-1 text-xs "+colors[row.change]}>{status}</span></td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
  </section>;
}
