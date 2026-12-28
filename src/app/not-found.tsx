import { Server, Unplug } from "lucide-react";
import { WorkspaceRecoveryLink } from "@/components/workspace-recovery-link";

export default function NotFound() {
  return <main id="main" className="grid min-h-[85svh] place-items-center px-5 py-12">
    <section className="panel relative isolate w-full max-w-xl overflow-hidden px-6 py-10 text-center sm:py-14">
      <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-48 bg-gradient-to-b from-primary/5 to-transparent"/>
      <div aria-hidden dir="ltr" className="mx-auto mb-7 flex w-fit items-center gap-4 text-7xl font-bold text-primary sm:text-8xl">
        <span>4</span>
        <div className="relative grid h-20 w-20 place-items-center rounded-3xl border border-primary/15 bg-card text-brand shadow-sm sm:size-24">
          <Server size={50} strokeWidth={1.45}/>
          <span className="absolute -bottom-2 -right-2 rounded-full border-4 border-card bg-primary p-2 text-white"><Unplug size={18}/></span>
        </div>
        <span>4</span>
      </div>
      <h1 className="text-xl font-bold sm:text-2xl">صفحه پیدا نشد</h1>
      <p className="mx-auto mt-3 mb-7 max-w-sm text-sm leading-7 text-muted-foreground">ممکن است نشانی اشتباه باشد یا این صفحه در اطلس جابه‌جا شده باشد.</p>
      <WorkspaceRecoveryLink missing/>
    </section>
  </main>;
}
