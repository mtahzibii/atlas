"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, X } from "lucide-react";
export function Toast({ message }: { message: string }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => { setVisible(true); const timer = window.setTimeout(() => setVisible(false), 5000); return () => window.clearTimeout(timer); }, [message]);
  if (!message || !visible) return null;
  return <div role="status" className="fixed bottom-5 right-5 z-[100] flex w-max max-w-[min(28rem,calc(100vw-2.5rem))] items-center gap-3 rounded-xl border border-teal-200 bg-card px-4 py-3 text-sm text-success shadow-lg motion-safe:animate-[toast-life_5s_ease_both]"><CheckCircle2 size={20} className="shrink-0"/><span className="min-w-0 break-words leading-6">{message}</span><button type="button" aria-label="بستن اعلان" onClick={()=>setVisible(false)} className="mr-auto p-1"><X size={16}/></button></div>;
}
