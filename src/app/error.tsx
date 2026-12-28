"use client";
import { Button } from "@/components/ui/button";
import { WorkspaceRecoveryLink } from "@/components/workspace-recovery-link";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main id="main" className="p-4 sm:p-10">
    <section role="alert" className="panel p-6 sm:p-8">
      <h1 className="text-xl font-bold">نمایش صفحه با مشکل روبه‌رو شد</h1>
      <p className="my-4 leading-8 text-muted-foreground">دوباره تلاش کنید. اگر مشکل ادامه داشت، با مسئول سامانه تماس بگیرید.</p>
      <div className="flex flex-wrap gap-2"><Button onClick={reset}>تلاش دوباره</Button><WorkspaceRecoveryLink/></div>
    </section>
  </main>;
}
