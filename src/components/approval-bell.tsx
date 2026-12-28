"use client";

import { Bell } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { persianDigits } from "@/lib/date";
import { requestJson } from "@/modules/auth/client";

import {InboxMessage,type InboxItem} from "@/modules/assembly/review-actions";

export function ApprovalBell({username}:{username:string}) {
  const [items,setItems] = useState<InboxItem[]>([]);
  const [failed,setFailed] = useState(false);
  const [seen,setSeen]=useState(0);
  const key="atlas.inbox.seen."+username;
  function markSeen(messages:InboxItem[]){
    const date=Math.max(0,...messages.filter(m=>m.reply).map(m=>new Date(m.date).getTime()));
    if(!date)return;
    setSeen(date);
    try{localStorage.setItem(key,String(date));}catch{}
  }
  const count=items.filter(m=>m.revision!==undefined || m.reply&&new Date(m.date).getTime()>seen).length;
  const panel = useRef<HTMLDetailsElement>(null);

  useEffect(()=>{
    try{setSeen(Number(localStorage.getItem(key))||0);}catch{}
    let active = true, loading = false, queued=false;
    let lastSnapshot:string|undefined;
    async function refresh() {
      if(document.hidden)return;
      if(loading){queued=true;return;}
      loading = true;
      try {
        const result = await requestJson("/api/workflow/notifications");
        if(active){
          const snapshot=JSON.stringify(result.map((m:InboxItem)=>[m.id,m.revision,m.date]));
          if(lastSnapshot!==undefined && snapshot!==lastSnapshot && window.location.pathname==="/notifications"){
            window.dispatchEvent(new Event("atlas-inbox-updated"));
          }
          lastSnapshot=snapshot;
          setItems(result);
          setFailed(false);
          if(panel.current?.open||window.location.pathname==="/notifications")markSeen(result);
        }
      } catch {
        if (active) setFailed(true);
      } finally { loading=false;if(active&&queued){queued=false;void refresh();} }
    }
    function outside(event:MouseEvent) {
      if (panel.current && !panel.current.contains(event.target as Node)) panel.current.open=false;
    }
    void refresh();
    const timer = window.setInterval(refresh,20000);
    document.addEventListener("visibilitychange",refresh);
    document.addEventListener("click",outside);
    window.addEventListener("atlas-approvals",refresh);
    return ()=>{
      active=false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange",refresh);
      document.removeEventListener("click",outside);
      window.removeEventListener("atlas-approvals",refresh);
    };
  },[key]);
  return <details ref={panel} className="relative shrink-0" onToggle={event=>{
    if(event.currentTarget.open){markSeen(items);window.dispatchEvent(new Event("atlas-approvals"));}
  }} onKeyDown={event=>{if(event.key==="Escape") event.currentTarget.open=false;}}>
    <summary className="relative grid size-10 cursor-pointer list-none place-items-center rounded-lg hover:bg-muted" aria-label={"اعلان‌ها، "+count+" پیام جدید یا در انتظار بررسی"}>
      <Bell size={20}/>
      <span aria-live="polite" className="absolute -end-1 -top-1 rounded-full bg-red-600 px-1.5 text-xs leading-5 text-white empty:hidden">{count ? persianDigits(count) : null}</span>
    </summary>
    <section className="fixed inset-x-3 z-50 mt-2 max-h-[65vh] overflow-auto rounded-xl border border-border bg-card p-2 shadow-lg sm:absolute sm:inset-x-auto sm:end-0 sm:w-96">
      <div className="flex items-center justify-between p-2"><h2 className="text-sm font-bold">صندوق پیام‌ها</h2><a href="/notifications" className="text-sm font-medium text-primary underline-offset-4 hover:underline">مشاهده همه پیام‌ها</a></div>
      {failed ? <p className="p-2 text-sm text-danger">دریافت اعلان‌ها انجام نشد.</p> : !items.length && <p className="p-2 text-sm text-muted-foreground">پیامی دریافت نکرده‌اید.</p>}
      {items.map(item=><InboxMessage key={item.id+String(item.date)} item={item}/>)}
    </section>
  </details>;
}
