import { BrandLogo } from "@/components/brand-logo";
import { ShieldCheck } from "lucide-react";
import { LoginForm } from "@/modules/auth/login-form";
import { currentActor } from "@/modules/auth/service";
import { redirect } from "next/navigation";
export default async function Login() {
  if(await currentActor()) redirect("/");
  return <main id="main" className="grid min-h-screen place-items-center p-6"><section className="panel w-full max-w-md p-8 shadow-sm"><div className="mb-8 flex flex-col items-center gap-4 text-center"><BrandLogo/><h1 dir="ltr" className="text-2xl font-bold tracking-wider">HPDS ATLAS</h1><p className="text-xs text-muted-foreground">سامانه مدیریت فرآیند تولید</p></div><h2 className="mb-6 text-xl font-bold">ورود به فضای کاری</h2><LoginForm/><div className="mt-6 flex items-center gap-2 border-t border-border pt-5 text-xs text-muted-foreground"><ShieldCheck size={16}/>سامانه داخلی HPDS · نشست امن</div></section></main>;
}
