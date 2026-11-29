"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Boxes, LayoutDashboard, ClipboardList, Server, CircuitBoard, ChartNoAxesCombined, Settings2, Search, Command, Menu, X, ArrowUpLeft, Layers3, PanelRightClose, PanelRightOpen } from "lucide-react";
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
  const [menu, setMenu] = useState(false), [collapsed,setCollapsed] = useState(false);
  const [query, setQuery] = useState("");
  const [searchReady, setSearchReady] = useState(false);
  const search = useRef<HTMLDialogElement>(null);
  useEffect(()=>{try{setCollapsed(localStorage.getItem("atlas-sidebar-collapsed")==="true")}catch{}},[]);
  function toggleSidebar(){setCollapsed(v=>{try{localStorage.setItem("atlas-sidebar-collapsed",String(!v))}catch{}return !v;});}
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
    {menu && <button title="بستن منو" aria-label="بستن منو" className="fixed inset-y-0 left-0 right-64 z-30 bg-black/40 lg:hidden" onClick={() => setMenu(false)} />}
    <aside aria-label="ناوبری اصلی" className={cn("fixed inset-y-0 right-0 z-40 flex w-64 flex-col border-l border-border bg-card text-foreground transition-[width,transform] duration-200 lg:translate-x-0",collapsed?"lg:w-20":"lg:w-64",menu?"translate-x-0":"invisible translate-x-full lg:visible")}>
      <Link href="/" className={cn("flex h-20 shrink-0 items-center gap-2 border-b border-border px-4",collapsed&&"lg:justify-center lg:px-2")}><span className={cn(collapsed&&"lg:hidden")}><BrandLogo compact/></span><span className={cn(collapsed&&"lg:hidden")}><strong dir="ltr" className="block text-lg font-bold tracking-wider text-primary">ATLAS</strong><span className="whitespace-nowrap text-[11px] text-muted-foreground">مدیریت فرآیند تولید</span></span>{collapsed&&<span className="hidden size-10 place-items-center rounded-xl bg-primary text-lg font-bold text-white lg:grid">A</span>}</Link>
      <nav aria-label="بخش‌های سامانه" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-5">
        {navigation.map(({href,label,icon:Icon},index)=>{const active=href==="/"?pathname==="/":pathname===href||pathname.startsWith(href+"/");return <div key={href}>{[9,10].includes(index)&&<p className={cn("mb-2 mt-4 px-3 text-[11px] font-semibold text-muted-foreground first:mt-0",collapsed&&"lg:hidden")}>{index===9?"تحلیل و گزارش":"مدیریت سامانه"}</p>}<Link href={href} onClick={()=>setMenu(false)} title={label} aria-label={label} aria-current={active?"page":undefined} className={cn("flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",active?"bg-primary/10 text-primary":"text-muted-foreground hover:bg-muted hover:text-foreground",collapsed&&"lg:justify-center lg:px-0")}><Icon size={19} className="shrink-0"/><span className={cn(collapsed&&"lg:hidden")}>{label}</span></Link></div>})}
      </nav>
      <div className={cn("m-3 rounded-xl border border-border bg-muted/60 p-3 text-xs text-muted-foreground",collapsed&&"lg:hidden")}><div className="flex items-center gap-2 font-semibold text-foreground"><span className="size-2 rounded-full bg-brand"/>HPDS Atlas</div><div className="mt-2 flex justify-between"><span>نسخه ارزیابی</span><span dir="ltr">0.9.0</span></div></div>
    </aside>
    <div className={cn("min-w-0 transition-[margin] duration-200",collapsed?"lg:mr-20":"lg:mr-64")}>
      <header className="flex min-h-18 items-center gap-3 border-b border-border bg-card px-4 md:px-7">
        <Button variant="outline" className="lg:hidden" aria-label="باز کردن منو" onClick={()=>setMenu(true)}><Menu size={19}/></Button>
        <Button variant="outline" className="hidden lg:inline-flex" aria-label={collapsed?"باز کردن سایدبار":"جمع کردن سایدبار"} aria-expanded={!collapsed} onClick={toggleSidebar}>{collapsed?<PanelRightOpen size={19}/>:<PanelRightClose size={19}/>}</Button>
        <button disabled={!searchReady} aria-haspopup="dialog" aria-controls="workspace-search" onClick={() => search.current?.showModal()} className="flex min-h-11 min-w-0 w-full max-w-md items-center gap-3 rounded-xl border border-border bg-background px-4 text-sm text-muted-foreground"><Search size={19}/><span className="flex-1 text-right">جستجو در اطلس...</span><kbd dir="ltr" className="hidden rounded border border-border bg-card px-2 py-1 text-xs sm:block">Ctrl K</kbd></button>
        <div className="mr-auto hidden text-sm text-muted-foreground md:block">{date}</div>
        <SessionControls name={user.displayName}/>
      </header>
      <div className="flex items-center justify-between gap-2 border-b border-border bg-card px-5 py-1.5 text-xs leading-6 text-muted-foreground md:px-9"><span role="note">نسخه ۰.۹.۰ — طراحی یکپارچه اطلس</span>{compactList && <Button type="button" variant="ghost" className="h-7" aria-label="بازگشت به صفحه قبل" onClick={() => window.history.length > 1 ? router.back() : router.push("/")}>بازگشت<ArrowRight size={16} aria-hidden className="rotate-180"/></Button>}</div>
      <main id="main" className={cn("mx-auto max-w-400 px-4 md:px-7", compactList ? "py-2" : "py-3 md:py-4")}>{pathname !== "/" && !compactList && <div className="mb-2 flex justify-end"><Button type="button" variant="ghost" aria-label="بازگشت به صفحه قبل" onClick={() => window.history.length > 1 ? router.back() : router.push("/")}>بازگشت<ArrowRight size={18} aria-hidden className="rotate-180"/></Button></div>}{children}</main>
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
