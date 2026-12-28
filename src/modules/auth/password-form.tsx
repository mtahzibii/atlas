"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { passwordSchema } from "./policy";
import { requestJson } from "./client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
const schema = z.object({currentPassword:z.string().min(1,"رمز فعلی را وارد کنید."),newPassword:passwordSchema,confirmation:z.string()}).refine(v=>v.newPassword===v.confirmation,{message:"تکرار رمز با رمز جدید یکسان نیست.",path:["confirmation"]});
export function PasswordForm() {
  const [message,setMessage] = useState("");
  const {register,handleSubmit,formState:{errors,isSubmitting}} = useForm<z.infer<typeof schema>>({resolver:zodResolver(schema)});
  return <form className="panel max-w-lg space-y-5 p-4 sm:p-6" onSubmit={handleSubmit(async data=>{try{await requestJson("/api/auth/password","POST",data);window.location.assign("/login");}catch(e){setMessage((e as Error).message);}})}>
    {([{key:"currentPassword",label:"رمز فعلی"},{key:"newPassword",label:"رمز جدید"},{key:"confirmation",label:"تکرار رمز جدید"}] as const).map(f=><div key={f.key}><label className="mb-2 block text-sm" htmlFor={f.key}>{f.label}</label><Input id={f.key} type="password" dir="ltr" autoComplete={f.key==="currentPassword"?"current-password":"new-password"} aria-invalid={!!errors[f.key]} aria-describedby={errors[f.key] ? `${f.key}-error` : undefined} {...register(f.key)}/>{errors[f.key]&&<p id={`${f.key}-error`} className="mt-2 text-xs text-danger">{errors[f.key]?.message}</p>}</div>)}
    <p className="text-xs leading-7 text-muted-foreground">حداقل ۱۲ کاراکتر. پس از تغییر رمز، همه نشست‌های شما بسته می‌شوند و باید دوباره وارد شوید.</p>{message&&<p role="alert" className="text-sm text-danger">{message}</p>}<Button type="submit" disabled={isSubmitting}>ذخیره رمز جدید</Button>
  </form>;
}
