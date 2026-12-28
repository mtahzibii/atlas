"use client";
import {useEffect} from "react";
import {useRouter} from "next/navigation";

export function InboxRefresh(){
  const router=useRouter();
  useEffect(()=>{
    const refresh=()=>router.refresh();
    window.addEventListener("atlas-inbox-updated",refresh);
    return ()=>window.removeEventListener("atlas-inbox-updated",refresh);
  },[router]);
  return null;
}
