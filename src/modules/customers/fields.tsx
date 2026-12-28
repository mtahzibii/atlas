import type {ReactNode} from "react";
import {FilePicker} from "@/components/file-upload";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import type {Customer} from "@/modules/catalog/types";

function Field({label,children}:{label:string;children:ReactNode}){
  return <label className="grid gap-2 text-sm"><span>{label}</span>{children}</label>;
}
type Fields=Pick<Customer,"abbreviation"|"code"|"address"|"activity"|"website"|"logoData">;
export function CustomerFields({draft,update,setDialogError}:{
  draft:Fields;update:(key:Exclude<keyof Fields,"code">,value:string)=>void;setDialogError:(message:string)=>void
}){
  return <><Field label="اسم اختصار مشتری"><Input maxLength={100} value={draft.abbreviation} onChange={e=>update("abbreviation",e.target.value)}/></Field>
    <Field label="کد مشتری"><Input readOnly dir="ltr" value={draft.code || "پس از ثبت توسط سیستم اختصاص می‌یابد"}/></Field>
    <Field label="آدرس مشتری"><textarea rows={3} maxLength={3000} className="rounded-xl border border-border bg-card p-3" value={draft.address} onChange={e=>update("address",e.target.value)}/></Field>
    <Field label="حوزه فعالیت مشتری"><Input maxLength={300} value={draft.activity} onChange={e=>update("activity",e.target.value)}/></Field>
    <Field label="آدرس اینترنتی (اختیاری)"><Input type="url" dir="ltr" value={draft.website} onChange={e=>update("website",e.target.value)}/></Field>
    <FilePicker label="لوگوی مشتری (اختیاری)" accept="image/png,image/jpeg" hasFile={!!draft.logoData} onPick={([f])=>{if(!f)return;if(f.size>256000){setDialogError("لوگو باید PNG یا JPEG و حداکثر ۲۵۶ کیلوبایت باشد.");return;}const reader=new FileReader();reader.onload=()=>update("logoData",String(reader.result));reader.readAsDataURL(f);}}/>{draft.logoData && <div className="flex items-center gap-3"><img alt="لوگوی مشتری" src={draft.logoData} className="size-16 rounded-lg object-contain"/><Button type="button" variant="ghost" onClick={()=>update("logoData","")}>برداشتن لوگو</Button></div>}</>;
}
