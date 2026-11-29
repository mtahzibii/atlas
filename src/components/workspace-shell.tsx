"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Boxes, LayoutDashboard, ClipboardList, Server, CircuitBoard, ChartNoAxesCombined, Settings2, Search, Command, Menu, X, ArrowUpLeft, Layers3, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SessionControls } from "@/modules/auth/session-controls";
import { SearchResults } from "@/modules/search/results";
import { BrandLogo } from "@/components/brand-logo";
const navigation = [
  { href: "/", label: "داشبورد", icon: LayoutDashboard },
  { href: "/orders", label: "سفارش‌های مشتریان", icon: ClipboardList },
  { href: "/units", label: "دستگاه‌ها", icon: Server },
  { href: "/tested-parts", label: "قطعات تست‌شده", icon: CircuitBoard },
  { href: "/serials", label: "ردیابی سریال", icon: Search },
  { href: "/documents", label: "مستندات", icon: ClipboardList },
  { href: "/search", label: "جستجوی پیشرفته", icon: Search },
  { href: "/checklists", label: "چک‌لیست‌های تولید", icon: ClipboardList },
  { href: "/workflow-settings", label: "تنظیمات مراحل", icon: Layers3 },
  { href: "/reports", label: "گزارش‌ها", icon: ChartNoAxesCombined },
  { href: "/admin", label: "مدیریت", icon: Settings2 },
  { href: "/catalog", label: "کاتالوگ و LOM", icon: Boxes },
];
export function WorkspaceShell({ children, date, user }: { children: React.ReactNode; date: string; user:{displayName:string;username:string} }) {
  const pathname = usePathname(), router = useRouter();
  const compactList = ["/orders", "/units", "/tested-parts"].includes(pathname);
  const [menu, setMenu] = useState(false);
  const [query, setQuery] = useState("");
  const [searchReady, setSearchReady] = useState(false);
  const search = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); search.current?.showModal(); }
      if (event.key === "Escape") setMenu(false);
    };
    window.addEventListener("keydown", onKey);
    setSearchReady(true);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return <div className="min-h-screen">
    {menu && <button title="بستن منو" aria-label="بستن منو" className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setMenu(false)} />}
    <aside aria-label="ناوبری اصلی" className={cn("fixed inset-y-0 right-0 z-40 flex w-64 flex-col bg-sidebar text-white transition-transform lg:translate-x-0", menu ? "translate-x-0" : "translate-x-full")}>
      <Link href="/" className="flex items-center gap-2 px-4 py-6"><BrandLogo compact/><span><strong dir="ltr" className="block text-xl tracking-wider">ATLAS</strong><span className="whitespace-nowrap text-[11px] text-slate-300">مدیریت فرآیند تولید</span></span></Link>
      <div className="mx-6 mb-5 border-t border-white/10"/>
      <p className="px-7 pb-3 text-xs text-slate-400">فضای کاری تولید</p>
      <nav className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 pb-3">{navigation.map(({ href, label, icon: Icon }) => <Link key={href} href={href} onClick={() => setMenu(false)} title={label} aria-current={pathname === href ? "page" : undefined} className={cn("flex min-h-12 items-center gap-3 rounded-xl px-4 text-sm transition-colors", pathname === href ? "bg-teal-400/15 text-teal-200 ring-1 ring-teal-400/20" : "text-slate-300 hover:bg-white/10 hover:text-white")}><Icon size={20}/>{label}</Link>)}</nav>
      <div className="mx-5 mt-auto mb-6 rounded-xl border border-white/10 bg-white/5 p-4"><div className="flex items-center gap-2 text-sm"><Boxes size={18} className="text-teal-300"/>یک مسیر، ردیابی کامل</div><p className="mt-2 text-xs leading-6 text-slate-300">از اولین قطعه تا تحویل نهایی دستگاه</p><div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-xs text-slate-400"><span>نسخه ارزیابی</span><span dir="ltr">M8 / 0.8.5</span></div></div>
    </aside>
    <div className="lg:mr-64">
      <header className="flex min-h-22 items-center gap-4 border-b border-border bg-card px-5 md:px-9">
        <Button variant="ghost" className="lg:hidden" aria-label="باز کردن منو" onClick={() => setMenu(true)}><Menu/></Button>
        <button disabled={!searchReady} aria-haspopup="dialog" aria-controls="workspace-search" onClick={() => search.current?.showModal()} className="flex min-h-11 w-full max-w-md items-center gap-3 rounded-xl border border-border bg-background px-4 text-sm text-muted-foreground"><Search size={19}/><span className="flex-1 text-right">جستجو در اطلس...</span><kbd dir="ltr" className="hidden rounded border border-border bg-card px-2 py-1 text-xs sm:block">Ctrl K</kbd></button>
        <div className="mr-auto hidden text-sm text-muted-foreground md:block">{date}</div>
        <SessionControls name={user.displayName}/>
      </header>
      <div className="flex items-center justify-between gap-2 border-b border-teal-200 bg-teal-50 px-5 py-1.5 text-xs leading-6 text-teal-900 md:px-9"><span role="note">نسخه ۰.۸.۵ — بهبود رابط کاربری، چک‌لیست‌ها و خروجی گزارش‌ها</span>{compactList && <Button type="button" variant="ghost" className="h-7" aria-label="بازگشت به صفحه قبل" onClick={() => window.history.length > 1 ? router.back() : router.push("/")}>بازگشت<ArrowRight size={16} aria-hidden className="rotate-180"/></Button>}</div>
      <main id="main" className={cn("mx-auto max-w-400 px-5 md:px-9", compactList ? "py-2" : "py-3 md:py-4")}>{pathname !== "/" && !compactList && <div className="mb-2 flex justify-end"><Button type="button" variant="ghost" aria-label="بازگشت به صفحه قبل" onClick={() => window.history.length > 1 ? router.back() : router.push("/")}>بازگشت<ArrowRight size={18} aria-hidden className="rotate-180"/></Button></div>}{children}</main>
      <footer className="flex flex-wrap justify-between gap-2 px-9 pb-6 text-xs text-muted-foreground"><span>شرکت پردازش و ذخیره‌سازی سریع داده</span><span dir="ltr">HPDS · Production Workspace</span></footer>
    </div>
    <dialog id="workspace-search" ref={search} aria-labelledby="search-title" className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl border border-border bg-card p-6 text-foreground shadow-xl backdrop:bg-slate-950/50">
      <div className="mb-4 flex items-center justify-between"><h2 id="search-title" className="font-bold">رفتن به بخش‌ها</h2><Button variant="ghost" onClick={() => search.current?.close()} aria-label="بستن جستجو"><X size={20}/></Button></div>
      <label htmlFor="global-search" className="sr-only">نام بخش</label><input id="global-search" maxLength={100} autoFocus value={query} onChange={e => setQuery(e.target.value)} className="mb-4 min-h-12 w-full rounded-xl border border-border px-3" placeholder="نام بخش را بنویسید..."/>
      <div className="mb-4 space-y-3 border-b border-border pb-4"><SearchResults query={query} onNavigate={() => search.current?.close()}/></div>
      {navigation.filter(n => n.label.includes(query.trim())).map(n => <Link key={n.href} onClick={() => search.current?.close()} href={n.href} className="flex min-h-12 items-center justify-between rounded-lg px-3 hover:bg-muted">{n.label}<ArrowUpLeft size={18}/></Link>)}
      {!navigation.some(n => n.label.includes(query.trim())) && <p className="py-6 text-center text-sm text-muted-foreground">بخشی با این نام پیدا نشد.</p>}
    </dialog>
  </div>;
}
