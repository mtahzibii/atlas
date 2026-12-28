"use client";

import {useState} from "react";
import {CheckCheck,Trash2} from "lucide-react";
import {askDecision} from "@/components/decision-dialog";
import {persianDigits} from "@/lib/date";
import {requestJson} from "@/modules/auth/client";
import {InboxMessage,type InboxItem} from "@/modules/assembly/review-actions";

export function InboxList({items,pendingOnly}:{items:InboxItem[];pendingOnly:boolean}){
  const [selected,setSelected]=useState<string[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [removed,setRemoved]=useState<string[]>([]);
  const visible=items.filter(m=>pendingOnly||!removed.includes(m.messageId));
  const available=visible.filter(m=>!m.dismissed&&!removed.includes(m.messageId));
  const chosen=available.filter(m=>selected.includes(m.messageId));
  const all=chosen.length===available.length;
  const stages=chosen.filter(m=>m.stepRevision!==undefined && m.unitId);
  async function approve(){
    if(busy || !stages.length)return;
    setBusy(true);setError("");
    try{
      const comment=await askDecision("توضیحات برای هر "+persianDigits(stages.length)+" مرحلهٔ انتخاب‌شده ثبت می‌شود.","approval");
      if(comment===null)return;
      await requestJson("/api/workflow/notifications/approve","POST",stages.map(({id,unitId,revision,stepRevision})=>({id,unitId,revision,stepRevision,comment:comment||undefined})));
      setSelected([]);
      window.dispatchEvent(new Event("atlas-approvals"));
      window.dispatchEvent(new Event("atlas-inbox-updated"));
    }catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }
  async function dismiss(messages:InboxItem[]){
    if(busy||!messages.length)return;
    const ids=messages.map(m=>m.messageId);
    const subject=ids.length===1?"این پیام":persianDigits(ids.length)+" پیام انتخاب‌شده";
    const pending=messages.some(m=>m.revision!==undefined);
    setBusy(true);
    setError("");
    try{
      if(!await askDecision(subject+" از صندوق شما حذف شود؟"+(pending?" درخواست باز از بخش «در انتظار بررسی» همچنان قابل رسیدگی است.":"")))return;
      await requestJson("/api/workflow/notifications/dismiss","POST",{ids});
      setRemoved(previous=>[...previous,...ids]);
      setSelected(previous=>previous.filter(id=>!ids.includes(id)));
      window.dispatchEvent(new Event("atlas-approvals"));
      window.dispatchEvent(new Event("atlas-inbox-updated"));
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  return <>
    {available.length>1&&<div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-border text-xs text-muted-foreground">
      <label className="flex cursor-pointer items-center gap-2">
        <input type="checkbox" className="size-4 accent-primary" checked={all} disabled={busy}
          ref={node=>{if(node)node.indeterminate=chosen.length>0&&!all;}}
          onChange={()=>setSelected(all?[]:available.map(m=>m.messageId))}/>
        انتخاب همه در این صفحه
      </label>
      {stages.length>0&&<button disabled={busy} type="button" className="ms-auto flex items-center gap-1 rounded-lg bg-primary px-3 py-2 text-white transition-colors hover:bg-primary/90" onClick={()=>void approve()}><CheckCheck size={16}/>تأیید مراحل ({persianDigits(stages.length)})</button>}
      {chosen.length>0&&<button type="button" className="flex items-center gap-1.5 py-2 text-danger" disabled={busy}
        onClick={()=>void dismiss(chosen)}><Trash2 size={15}/>حذف انتخاب‌شده‌ها ({persianDigits(chosen.length)})</button>}
    </div>}
    {error&&<p role="alert" className="py-2 text-sm text-danger">{error}</p>}
    {visible.map(item=>{
      const id=item.messageId;
      const hidden=item.dismissed||removed.includes(id);
      const label=item.title+" دستگاه "+persianDigits(item.productionId);
      return <div key={id} className="flex items-start gap-2 border-b border-border/70 px-1 transition-colors last:border-0 hover:bg-muted/40 focus-within:bg-primary/5 has-[:checked]:bg-primary/5 sm:gap-4 sm:px-3">
        {available.length>1&&!hidden&&<input type="checkbox" disabled={busy} className="mt-5 size-4 shrink-0 cursor-pointer accent-primary"
          aria-label={"انتخاب "+label} checked={selected.includes(id)}
          onChange={e=>setSelected(e.target.checked?[...selected,id]:selected.filter(value=>value!==id))}/>}
        <div className="min-w-0 flex-1"><InboxMessage item={item}/></div>
        {!hidden&&<button type="button" aria-label={"حذف "+label} title="حذف از صندوق من" disabled={busy}
          className="mt-3 grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-red-50 hover:text-danger focus-visible:text-danger"
          onClick={()=>void dismiss([item])}><Trash2 size={16}/></button>}
      </div>;
    })}
  </>;
}
