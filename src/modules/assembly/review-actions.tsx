"use client";
import { askDecision } from "@/components/decision-dialog";
import { useState } from "react";
import { Check, X, Clock3, CircleCheck, CircleX, Mail, ArrowUpLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requestJson } from "@/modules/auth/client";
import { persianDigits } from "@/lib/date";
import type { Message } from "@/modules/workflow/notifications";

export type InboxItem=Omit<Message,"date">&{date:Date|string};

export function ReviewActions({id,revision,stepRevision,stale}:{id:string;revision:number;stepRevision?:number;stale?:boolean}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[result,setResult]=useState("");

  async function decide(decision:"APPROVE"|"REJECT") {
    if(busy)return;
    setBusy(true);
    setError("");
    try {
      const comment=decision==="REJECT"?await askDecision("دلیل رد درخواست را برای ارسال به کارشناس وارد کنید.",true):await askDecision("در صورت نیاز، توضیحات تأیید را برای کارشناس بنویسید.","approval");
      if(comment===null)return;
      if(stepRevision!==undefined){
        await requestJson("/api/workflow/steps/"+id,"POST",{
          expectedRevision:stepRevision,expectedUnitRevision:revision,action:decision,reason:comment||"بررسی و تأیید مرحله"
        });
      }else{
        await requestJson("/api/assembly/changes/"+id,"POST",{
          expectedRevision:revision,decision,note:comment||"تأیید تغییر قطعات"
        });
      }
      setResult(decision==="APPROVE"?"درخواست تأیید شد.":"درخواست رد شد.");
      window.dispatchEvent(new Event("atlas-approvals"));
      window.dispatchEvent(new Event("atlas-inbox-updated"));
    } catch(e) {setError((e as Error).message);}
    finally {setBusy(false);}
  }
  if(result)return <p role="status" className="text-sm font-medium">{result}</p>;
  return <div className="flex flex-wrap items-center justify-end gap-2">
    {stale&&<p className="col-span-full text-xs text-warning">فهرست تغییر کرده است. فقط امکان رد این درخواست وجود دارد.</p>}

    {error&&<p role="alert" className="col-span-full order-last text-xs text-danger">{error}</p>}
    <div className="flex min-h-10 items-center gap-2">
      <Button type="button" compact className="bg-emerald-700 text-white hover:bg-emerald-800" disabled={busy||stale} onClick={()=>void decide("APPROVE")}><Check size={15}/>تأیید</Button>
      <Button type="button" compact variant="outline" className="border-rose-200 text-rose-700 hover:bg-rose-50" disabled={busy} onClick={()=>void decide("REJECT")}><X size={15}/>رد</Button>
    </div>
  </div>;
}

const dateFormat=new Intl.DateTimeFormat("fa-IR",{timeZone:"Asia/Tehran",dateStyle:"medium",timeStyle:"short"});
export function InboxMessage({item}:{item:InboxItem}){
  const pending=item.revision!==undefined;
  const href=item.stepRevision!==undefined ? "/units/"+item.unitId+"?tab=steps#stage-"+item.id : "/notifications?change="+item.id;
  const approved=item.status==="تأیید شد";
  const rejected=item.status==="رد شد" || item.status==="بازگشت برای اصلاح";
  const Icon=pending?Clock3:approved?CircleCheck:rejected?CircleX:Mail;
  const tone=pending?"bg-amber-50 text-amber-900":approved?"bg-emerald-50 text-emerald-800":rejected?"bg-rose-50 text-rose-800":"bg-muted text-muted-foreground";
  return <article className="min-w-0 space-y-2 py-4 text-sm">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <strong className="min-w-0 break-words font-semibold leading-6">{item.title} · دستگاه {persianDigits(item.productionId)}</strong>
      <span className={"inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs "+tone}>
        <Icon size={14} aria-hidden/>{pending?"در انتظار تأیید":item.status}
      </span>
    </div>
    <div className="flex flex-wrap items-center gap-x-2 text-xs leading-6 text-muted-foreground">
      <span>{item.reply?"پاسخ ":"درخواست "}<bdi>{item.by}</bdi></span>
      <span aria-hidden>·</span><time dateTime={new Date(item.date).toISOString()}>{dateFormat.format(new Date(item.date))}</time>
    </div>
    {!pending && item.reason && <p dir="rtl" className="text-right whitespace-pre-wrap break-words border-s-2 border-border ps-3 text-sm leading-7">{item.reason}</p>}
    {item.revision!==undefined && <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      {item.unitId && <a className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline" href={href}>مشاهده تغییر<ArrowUpLeft size={14} aria-hidden/></a>}
      <ReviewActions id={item.id} revision={item.revision} stepRevision={item.stepRevision} stale={item.stale}/>
    </div>}
  </article>;
}
