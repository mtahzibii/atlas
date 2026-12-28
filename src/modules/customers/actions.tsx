"use client";
import {RowAction,rowIcon as icon} from "@/components/ui/row-actions";
import {useId,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {Pencil,X} from "lucide-react";
import {RemoveProduction} from "@/components/remove-production";
import {requestJson} from "@/modules/auth/client";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {CustomerFields} from "./fields";
import type {Customer} from "@/modules/catalog/types";



export function CustomerActions({id,name,href,canManage,canDelete,onEdit}:{
  id:string;name:string;href:string;canManage:boolean;canDelete:boolean;onEdit?:()=>void
}){
  return <div className="flex w-fit items-center gap-0.5">
    <RowAction href={href} label={"مشاهده جزییات مشتری "+name}/>
    {canManage && (onEdit?<RowAction edit title="ویرایش مشتری" label={"ویرایش مشتری "+name} onClick={onEdit}/>:<EditCustomer id={id} name={name}/>)}
    {canDelete && <RemoveProduction kind="customers" id={id}/>}
  </div>;
}

function EditCustomer({id,name}:{id:string;name:string}){
  const dialog=useRef<HTMLDialogElement>(null), title=useId(), router=useRouter();
  const [draft,setDraft]=useState<Customer>(),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const endpoint="/api/catalog/customers/"+id;
  async function open(){
    setBusy(true);setError("");setDraft(undefined);dialog.current?.showModal();
    try {setDraft(await requestJson(endpoint));}catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  function update<K extends keyof Customer>(key:K,value:Customer[K]){
    setDraft(current=>current && {...current,[key]:value});
  }
  return <>
    <button type="button" className={icon} title="ویرایش مشتری" aria-label={"ویرایش مشتری "+name} disabled={busy} onClick={()=>void open()}><Pencil size={16} aria-hidden/></button>
    <dialog ref={dialog} aria-labelledby={title} onCancel={e=>{if(busy&&draft)e.preventDefault();}} className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-auto rounded-2xl border border-border bg-card p-5 text-right whitespace-normal text-foreground shadow-xl backdrop:bg-slate-950/45">
      <div className="mb-4 flex items-center justify-between"><h2 id={title} className="text-lg font-bold">ویرایش مشتری</h2>
      <button type="button" aria-label="بستن" disabled={busy&&!!draft} onClick={()=>dialog.current?.close()}><X size={18}/></button></div>
      {busy&&!draft&&<p role="status">در حال دریافت اطلاعات…</p>}
      {error&&<p role="alert" className="mb-3 text-danger">{error}</p>}
      {draft&&<form className="grid gap-4 text-sm" onSubmit={async e=>{
        e.preventDefault();setBusy(true);setError("");
        try {await requestJson(endpoint,"PATCH",draft);dialog.current?.close();router.refresh();}
        catch(e){setError((e as Error).message);dialog.current?.scrollTo(0,0);}
        finally{setBusy(false);}
      }}>
        <label className="grid gap-2">نام مشتری<Input required value={draft.name} onChange={e=>update("name",e.target.value)}/></label>
        <CustomerFields draft={draft} update={update} setDialogError={setError}/>
        <label className="grid gap-2">توضیحات<textarea className="min-h-24 rounded-xl border p-3" maxLength={3000} value={draft.description} onChange={e=>update("description",e.target.value)}/></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={draft.active} onChange={e=>update("active",e.target.checked)}/>فعال</label>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>dialog.current?.close()}>انصراف</Button><Button disabled={busy} type="submit">ذخیره تغییرات</Button></div>
      </form>}
    </dialog>
  </>;
}
