export function LoginBrand() {
  return <section dir="rtl" className="login-brand relative order-1 isolate flex min-h-64 min-w-0 items-center justify-center overflow-hidden bg-[#10263d] px-5 py-12 text-center text-white sm:min-h-80 lg:order-2 lg:min-h-svh" aria-label="HPDS ATLAS — سامانه مدیریت فرآیند تولید">
    <div className="login-brand-grid pointer-events-none absolute inset-0" aria-hidden="true"/>
    <div className="login-brand-glow pointer-events-none absolute inset-0" aria-hidden="true"/>
    <div className="pointer-events-none absolute left-1/2 top-1/2 size-[min(82vw,620px)] -translate-x-1/2 -translate-y-1/2 lg:size-[min(48vw,620px)]" aria-hidden="true">
      <div className="login-brand-orbit absolute inset-0 rounded-full border border-[#51a399]/30"><span className="absolute -top-1 left-1/2 size-2 rounded-full bg-[#9ce4d9] shadow-[0_0_18px_#51a399]"/></div>
      <div className="login-brand-orbit login-brand-orbit-reverse absolute inset-[12%] rounded-full border border-dashed border-[#51a399]/25"><span className="absolute top-1/2 -left-1 size-2 rounded-full bg-[#51a399] shadow-[0_0_14px_#51a399]"/></div>
      <div className="absolute inset-[24%] rounded-full border border-white/8"/>
    </div>
    <div className="relative z-10 w-full max-w-xl">
      <p dir="ltr" className="login-brand-name login-brand-letter text-[clamp(2.75rem,6.4vw,6.5rem)] leading-[1.3] font-black tracking-tight">HPDS ATLAS</p>
      <div className="login-brand-caption mx-auto mt-5 flex max-w-md flex-col items-center gap-4">
        <span aria-hidden="true" className="h-0.5 w-12 rounded-full bg-[#51a399]"/>
        <p className="text-[clamp(1rem,2.25vw,1.6rem)] font-semibold leading-relaxed text-[#bce8df]">سامانه مدیریت فرآیند تولید</p>
        <p className="text-sm leading-7 text-[#d3e6e6] sm:text-lg">شرکت پردازش و ذخیره سازی سریع داده <span dir="ltr">(HPDS)</span></p>
      </div>
    </div>
  </section>;
}
