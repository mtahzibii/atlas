import { BrandLogo } from "@/components/brand-logo";
import { ShieldCheck } from "lucide-react";
import { LoginForm } from "@/modules/auth/login-form";
import { LoginBrand } from "@/modules/auth/login-brand";
import { currentActor } from "@/modules/auth/service";
import { redirect } from "next/navigation";
export default async function Login() {
  if(await currentActor()) redirect("/");
  return <main id="main" className="grid min-h-svh bg-card lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
    <section className="order-2 flex min-w-0 flex-col items-center justify-center px-6 py-12 sm:px-12 lg:order-1 lg:py-16" aria-labelledby="login-title">
      <div className="w-full max-w-sm text-center">
        <div className="mb-10 flex flex-col items-center gap-4">
          <BrandLogo/>
          <div><p dir="ltr" className="text-sm font-semibold tracking-[0.18em] text-primary">HPDS ATLAS</p><p className="mt-1 text-sm text-muted-foreground">سامانه مدیریت فرآیند تولید</p></div>
        </div>
        <h1 id="login-title" className="mb-2 text-2xl font-bold">ورود به فضای کاری</h1>
        <p className="mb-7 text-sm leading-7 text-muted-foreground">برای ورود، اطلاعات حساب کاربری خود را وارد کنید.</p>
        <LoginForm/>
        <div className="mt-8 flex items-center justify-center gap-2 border-t border-border pt-5 text-xs text-muted-foreground"><ShieldCheck size={16} className="shrink-0 text-primary"/>سامانه داخلی HPDS · نشست امن</div>
      </div>
    </section>
    <LoginBrand/>
  </main>;
}
