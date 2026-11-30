"use client";
import { useState, type MouseEvent } from "react";
import { FileSpreadsheet, FileText, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ExportButtons({ excelHref, pdfHref }: { excelHref: string; pdfHref: string }) {
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  async function downloadPdf(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault(); if(busy)return; setBusy(true);setError("");
    try {
      const response=await fetch(pdfHref);
      if(!response.ok){const body=await response.json().catch(()=>null);throw new Error(response.status===413?"تعداد رکوردها بیش از ظرفیت PDF است؛ فیلتر دقیق‌تری اعمال کنید یا خروجی Excel بگیرید.":body?.error??"دریافت PDF انجام نشد.");}
      const url=URL.createObjectURL(await response.blob());const link=document.createElement("a");link.href=url;link.download="atlas-report.pdf";document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <div className="mr-auto flex flex-wrap items-center gap-2 print:hidden">
    <Button asChild variant="export"><a href={excelHref}><FileSpreadsheet size={16}/>خروجی Excel</a></Button>
    <Button asChild variant="pdf"><a href={pdfHref} aria-disabled={busy} aria-busy={busy} onClick={downloadPdf}>{busy?<LoaderCircle size={16} className="animate-spin"/>:<FileText size={16}/>}خروجی PDF</a></Button>
    {error&&<p role="alert" className="basis-full text-xs leading-6 text-danger">{error}</p>}
  </div>;
}
