"use client";
import { createRoot } from "react-dom/client";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "./ui/button";

function Decision({message, ask, finish}:{message:string;ask:boolean|"approval";finish:(value:string|null)=>void}){
  const optional=ask==="approval";
  const title=optional?"تأیید درخواست":ask?"ثبت دلیل":"تأیید عملیات";
  const description=useId();
  const dialog=useRef<HTMLDialogElement>(null);
  const [answer,setAnswer]=useState("");
  useEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    node.querySelector(ask?"textarea":"button")?.focus();
    return ()=>node.close();
  },[ask]);
  return <dialog ref={dialog} aria-describedby={description} dir="rtl" aria-label={title}
    onCancel={e=>{e.preventDefault();finish(null);}}
    className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-card p-6 text-foreground shadow-xl backdrop:bg-slate-950/45">
    <form className="space-y-5" onSubmit={e=>{e.preventDefault();finish(ask?answer.trim():"yes");}}>
      <h2 className="text-lg font-bold">{title}</h2>
      <p id={description} className="break-words text-sm leading-7">{message}</p>
      {ask&&<textarea dir="rtl" aria-label={optional?"توضیحات تأیید":"دلیل"} rows={3} minLength={3} maxLength={3000} required placeholder={optional?"توضیحات اختیاری (حداقل ۳ نویسه)":"حداقل ۳ نویسه"} className="w-full text-right rounded-xl border border-border bg-background p-3" value={answer} onChange={e=>setAnswer(e.target.value)}/>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={()=>finish(null)}>انصراف</Button>
        {optional&&<Button type="button" variant="outline" onClick={()=>finish("")}>ثبت بدون توضیحات</Button>}
        <Button type="submit" disabled={!!ask&&answer.trim().length<3}>{optional?"ثبت تأیید":ask?"ثبت دلیل":"تأیید"}</Button>
      </div>
    </form>
  </dialog>;
}

export function askDecision(message:string,ask:boolean|"approval"=false){
  return new Promise<string|null>(resolve=>{
    const host=document.createElement("div");
    document.body.append(host);
    const root=createRoot(host);
    root.render(<Decision message={message} ask={ask} finish={value=>{
      host.querySelector("dialog")?.close();
      root.unmount();host.remove();resolve(value);
    }}/>);
  });
}
