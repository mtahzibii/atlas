import { LoginForm } from "@/modules/auth/login-form";
import { LoginBrand } from "@/modules/auth/login-brand";
import { currentActor } from "@/modules/auth/service";
import { redirect } from "next/navigation";
export default async function Login() {
  if(await currentActor()) redirect("/");
  return <div className="grid min-h-svh grid-rows-[1fr_auto_auto] lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:grid-rows-[1fr_auto]">
    <main id="main" className="order-1 flex flex-col min-w-0 lg:col-start-1 lg:row-start-1">
      <section className="flex min-w-0 flex-1 flex-col items-center justify-center px-6 py-8 sm:px-12 lg:py-16" aria-labelledby="login-title">
        <div className="w-full max-w-sm text-center">
          <h1 id="login-title" className="mb-6 text-2xl font-bold">ورود به فضای کاری</h1>
          <LoginForm/>

        </div>
      </section>
    </main>
    <LoginBrand/>
    <footer className="order-3 lg:col-start-1 lg:row-start-2 px-6 pb-5 pt-2 text-center text-xs leading-6 text-muted-foreground">© ۱۴۰۵ شرکت پردازش و ذخیره‌سازی سریع داده. تمامی حقوق محفوظ است.</footer>

  </div>;
}
