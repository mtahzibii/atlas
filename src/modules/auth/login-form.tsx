"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Eye, EyeOff, LogIn } from "lucide-react";
import { loginSchema } from "./policy";
import { requestJson } from "./client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
export function LoginForm() {
  const [error,setError] = useState("");
  const [visible,setVisible] = useState(false);
  const {register,handleSubmit,formState:{errors,isSubmitting}} = useForm<z.input<typeof loginSchema>,unknown,z.output<typeof loginSchema>>({resolver:zodResolver(loginSchema)});
  return <form onSubmit={handleSubmit(async values=>{setError("");try{await requestJson("/api/auth/login","POST",values);window.location.assign("/");}catch(e){setError((e as Error).message);}})} className="space-y-5 text-right">
    <div><label htmlFor="username" className="mb-2 block text-sm">نام کاربری</label><Input id="username" autoFocus autoComplete="username" dir="ltr" {...register("username")} aria-invalid={!!errors.username}/>{errors.username&&<p className="mt-2 text-xs text-danger">{errors.username.message}</p>}</div>
    <div><label htmlFor="password" className="mb-2 block text-sm">رمز عبور</label><div className="relative"><Input id="password" className="pr-11" type={visible?"text":"password"} autoComplete="current-password" dir="ltr" {...register("password")} aria-invalid={!!errors.password}/><Button type="button" variant="ghost" className="absolute inset-y-0 right-1 my-auto h-9 w-9 p-0 text-muted-foreground" aria-label={visible?"پنهان کردن رمز":"نمایش رمز"} onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</Button></div></div>
    {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm leading-7 text-danger">{error}</p>}
    <Button disabled={isSubmitting} className="h-11 w-full" type="submit"><LogIn size={18}/>{isSubmitting?"در حال بررسی...":"ورود به سامانه"}</Button>
    <p className="text-center text-xs leading-7 text-muted-foreground">حساب کاربری توسط ادمین ساخته می‌شود. برای دریافت حساب یا بازنشانی رمز با مسئول سامانه تماس بگیرید.</p>
  </form>;
}
