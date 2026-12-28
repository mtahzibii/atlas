"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LogOut, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requestJson } from "./client";
export function SessionControls({name}:{name:string}) {
  const last = useRef(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  useEffect(()=>{
    const checkExpiry = ()=>{void fetch("/api/auth/me",{cache:"no-store"}).then(r=>{if(r.status===401)window.location.assign("/login");}).catch(()=>{});};
    // Read-only validity check: never refreshes lastSeenAt or extends the idle limit.
    const timer=window.setInterval(checkExpiry,60000);
    const onActivity = ()=>{
      if(document.visibilityState!=="visible" || Date.now()-last.current<60000) return;
      last.current=Date.now();
      requestJson("/api/auth/activity","POST",{}).catch(()=>window.location.assign("/login"));
    };
    // AUTH-05: only actual interaction refreshes inactivity, not a polling timer.
    window.addEventListener("pointerdown",onActivity);window.addEventListener("keydown",onActivity);
    return ()=>{window.clearInterval(timer);window.removeEventListener("pointerdown",onActivity);window.removeEventListener("keydown",onActivity);};
  },[]);
  return <div className="flex shrink-0 items-center gap-0.5 sm:gap-1"><span className="hidden max-w-28 truncate text-sm xl:block">{name}</span><Link href="/account" className="inline-flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground" title="تغییر رمز عبور" aria-label="تغییر رمز عبور"><KeyRound size={18}/></Link><Button aria-label="خروج از سامانه" className="size-10 p-0 hover:bg-rose-50 hover:text-danger" variant="ghost" disabled={busy} onClick={async()=>{setBusy(true);try{await requestJson("/api/auth/logout","POST",{});window.location.assign("/login");}catch{setError("خروج انجام نشد؛ دوباره تلاش کنید.");setBusy(false);}}}><LogOut size={18}/></Button>{error&&<span role="alert" className="text-xs text-danger">{error}</span>}</div>;
}
