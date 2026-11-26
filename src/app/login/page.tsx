import Link from "next/link";
import { Layers3, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
export default function Login() {
  return <main id="main" className="grid min-h-screen place-items-center p-6"><section className="panel w-full max-w-md p-8 shadow-sm"><div className="mb-7 flex items-center gap-3"><span className="rounded-xl bg-primary/10 p-3 text-primary"><Layers3 size={30}/></span><div><h1 dir="ltr" className="text-2xl font-bold">HPDS Atlas</h1><p className="mt-1 text-xs text-muted-foreground">سامانه مدیریت فرآیند تولید</p></div></div><h2 className="text-xl font-bold">ورود به فضای کاری</h2><p className="my-4 text-sm leading-8 text-muted-foreground">احراز هویت و حساب‌های کاربری در M1 فعال می‌شوند. در این مرحله می‌توانید رابط اولیه سامانه را بدون ورود مرور کنید.</p><div className="mb-6 rounded-xl bg-muted p-4 text-sm leading-7">پیش‌نمایش M0؛ هنوز حساب یا رمز نمونه‌ای ساخته نشده است.</div><Button asChild className="w-full"><Link href="/"><ArrowRight size={18}/>مشاهده پیش‌نمایش</Link></Button></section></main>;
}
