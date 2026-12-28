"use client";
import { ApprovalBell } from "./approval-bell";
import { safeListHref } from "@/lib/list-navigation";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowLeft, Boxes, LayoutDashboard, ClipboardList, Server, Files, ScanBarcode, ListChecks, CircuitBoard, ChartNoAxesCombined, Settings2, Search, Command, Menu, X, ArrowUpLeft, Layers3, PanelRightClose, PanelRightOpen, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SessionControls } from "@/modules/auth/session-controls";
import { SearchResults } from "@/modules/search/results";
import { canAccessWorkspaceSection } from "@/modules/auth/workspace-access";
import { LoadingState } from "./ui/loading-state";
import { WorkspaceFooter } from "./workspace-footer";
import { menuLabels } from "@/modules/auth/workspace-menu";
const workspaceNavigation = [
  { href: "/", label: menuLabels["/"], icon: LayoutDashboard },
  { href: "/customers", label: menuLabels["/customers"], icon: Users },
  { href: "/orders", label: menuLabels["/orders"], icon: ClipboardList },
  { href: "/units", label: menuLabels["/units"], icon: Server },
  { href: "/tested-parts", label: menuLabels["/tested-parts"], icon: CircuitBoard },
  { href: "/serials", label: menuLabels["/serials"], icon: ScanBarcode },
  { href: "/documents", label: menuLabels["/documents"], icon: Files },
  { href: "/search", label: menuLabels["/search"], icon: Search },
  {href:"/checklist-settings",label:menuLabels["/checklist-settings"],icon:ListChecks},
  { href: "/checklists", label: menuLabels["/checklists"], icon: ListChecks },
  { href: "/workflow-settings", label: menuLabels["/workflow-settings"], icon: Layers3 },
  { href: "/reports", label: menuLabels["/reports"], icon: ChartNoAxesCombined },
  { href: "/admin", label: menuLabels["/admin"], icon: Settings2 },
  { href: "/catalog", label: menuLabels["/catalog"], icon: Boxes },
];
export function WorkspaceShell({ children, version, date, user, permissions, visibleMenus }: {
  children: React.ReactNode;
  version: string;
  date: string;
  user: { displayName: string; username: string };
  permissions: readonly string[];
  visibleMenus: readonly string[];
}) {
  const [navigating, navigate] = useTransition();
  const [destination,setDestination] = useState("");
  const pathname = usePathname(), router = useRouter();
  const backToResults = safeListHref(useSearchParams().get("returnTo"));
  const navigation = workspaceNavigation.filter(({ href }) => visibleMenus.includes(href) && canAccessWorkspaceSection(href, permissions));

  const [menu, setMenu] = useState(false), [collapsed,setCollapsed] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const mobileClose = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menu) return;
    mobileClose.current?.focus();
    const desktop = window.matchMedia("(min-width: 64rem)");
    const onResize = () => { if (desktop.matches) setMenu(false); };
    desktop.addEventListener("change", onResize);
    return () => desktop.removeEventListener("change", onResize);
  }, [menu]);
  function closeMenu() {
    setMenu(false);
    requestAnimationFrame(() => menuTrigger.current?.focus());
  }
  const [query, setQuery] = useState("");
  const sectionResults = navigation.filter(({ label }) => label.includes(query.trim()));
  const [searchReady, setSearchReady] = useState(false);
  const search = useRef<HTMLDialogElement>(null);
  useEffect(()=>{try{setCollapsed(localStorage.getItem("atlas-sidebar-collapsed")==="true")}catch{}},[]);
  function toggleSidebar(){setCollapsed(v=>{try{localStorage.setItem("atlas-sidebar-collapsed",String(!v))}catch{}return !v;});}
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) { event.preventDefault(); search.current?.showModal(); }
      if (event.key === "Escape" && mobileClose.current?.offsetParent) closeMenu();
    };
    window.addEventListener("keydown", onKey);
    setSearchReady(true);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return <div className="atlas-shell min-h-screen">
    {menu && <button tabIndex={-1} aria-hidden="true" className="fixed inset-y-0 left-0 right-64 z-30 bg-black/40 lg:hidden" onClick={closeMenu} />}
    <aside id="workspace-menu" aria-label="ناوبری اصلی" className={cn("group/sidebar fixed inset-y-0 right-0 z-40 flex w-64 flex-col border-l border-border bg-card text-foreground shadow-[0_0_24px_-16px_rgba(27,65,112,0.28)] transition-[width,transform] duration-200 lg:translate-x-0",collapsed?"lg:w-20":"lg:w-64",menu?"translate-x-0":"invisible translate-x-full lg:visible")}>
      <div className={cn("relative flex min-h-16 shrink-0 items-center justify-center border-b border-border", collapsed && "lg:flex-col lg:justify-center lg:gap-0 lg:px-0 lg:py-1")}>
        <Link href="/" aria-label="HPDS ATLAS" className="min-w-0">
          <span dir="ltr" className={cn("login-latin block whitespace-nowrap text-xl font-extrabold tracking-[0.09em] text-foreground", collapsed && "lg:hidden")}>HPDS <span className="text-teal-700 dark:text-teal-300">ATLAS</span></span>
          {collapsed && <span className="hidden text-lg font-bold text-primary lg:block" aria-hidden>A</span>}
        </Link>
        <Button disabled={!searchReady} type="button" aria-controls="workspace-menu" variant="ghost" className={cn("hidden size-9 p-0 lg:inline-flex lg:pointer-fine:opacity-0 lg:group-hover/sidebar:opacity-100 lg:focus-visible:opacity-100", !collapsed && "absolute end-2")} aria-label={collapsed?"باز کردن سایدبار":"جمع کردن سایدبار"} aria-expanded={!collapsed} onClick={toggleSidebar}>{collapsed?<PanelRightOpen size={19}/>:<PanelRightClose size={19}/>}</Button>
      </div>
      {menu && <Button ref={mobileClose} type="button" variant="ghost" aria-label="بستن منو" onClick={closeMenu} className="absolute end-2 top-3 size-10 p-0 lg:hidden"><X size={18}/></Button>}
      <nav aria-label="بخش‌های سامانه" className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
        {navigation.map(({href,label,icon:Icon})=>{const active=href==="/"?pathname==="/":pathname===href||pathname.startsWith(href+"/");return <div key={href}><Link href={href} onNavigate={event=>{setMenu(false); if(pathname===href)return; event.preventDefault(); setDestination(label); navigate(()=>router.push(href));}} title={label} aria-label={label} aria-current={active?"page":undefined} className={cn("flex min-h-11 items-center gap-3 rounded-xl px-3 text-[13px] font-medium transition-colors",active?"bg-primary/10 font-semibold text-primary":"text-muted-foreground hover:bg-muted hover:text-foreground",collapsed&&"lg:justify-center lg:px-0")}><Icon size={19} aria-hidden strokeWidth={active?2:1.75} className="shrink-0"/><span className={cn(collapsed&&"lg:hidden")}>{label}</span></Link></div>})}
      </nav>
      <div className={cn("m-3 rounded-xl border border-border bg-muted/60 p-3 text-xs text-muted-foreground",collapsed&&"lg:hidden")}><div className="flex items-center gap-2 font-semibold text-foreground"><span className="size-2 rounded-full bg-brand"/>HPDS Atlas</div><div className="mt-2 flex justify-between"><span>نسخه ارزیابی</span><span dir="ltr">{version}</span></div></div>
    </aside>
    <div inert={menu} className={cn("flex min-h-dvh min-w-0 flex-col transition-[margin] duration-200",collapsed?"lg:mr-20":"lg:mr-64")}>
      <header className="flex min-h-16 items-center gap-2 sm:gap-3 border-b border-border bg-card px-4 md:px-7">
        <Button ref={menuTrigger} disabled={!searchReady} aria-controls="workspace-menu" aria-expanded={menu} variant="outline" className="lg:hidden" aria-label="باز کردن منو" onClick={()=>setMenu(true)}><Menu size={19}/></Button>
        <button disabled={!searchReady} aria-haspopup="dialog" aria-controls="workspace-search" onClick={() => search.current?.showModal()} aria-label="جستجو در اطلس" aria-keyshortcuts="Control+k Meta+k" className="flex min-h-10 min-w-0 w-full max-w-md items-center gap-2 rounded-xl border border-transparent bg-muted/75 px-3 text-sm text-muted-foreground hover:border-primary/25 hover:text-foreground"><Search size={18} className="shrink-0"/><span className="min-w-0 flex-1 truncate text-right">جستجو<span className="hidden sm:inline"> در اطلس</span>…</span><kbd dir="ltr" className="hidden rounded border border-border bg-card px-2 py-1 text-xs sm:block">Ctrl K</kbd></button>
        <div className="mr-auto hidden text-sm text-muted-foreground md:block">{date}</div>
        <ApprovalBell username={user.username}/>
        <SessionControls name={user.displayName}/>
      </header>

      <main id="main" className="atlas-workspace mx-auto w-full flex-1 max-w-400 px-4 py-5 sm:px-6 sm:py-7 xl:px-9">
        {backToResults ? <div className="mb-3 print:hidden"><Button asChild variant="ghost" className="text-primary"><Link href={backToResults}>بازگشت به نتایج<ArrowLeft size={16} aria-hidden/></Link></Button></div> : pathname !== "/" && <div className="mb-1 flex justify-end print:hidden"><Button type="button" variant="ghost" className="h-8 px-1 text-muted-foreground hover:bg-transparent hover:text-primary" aria-label="بازگشت به صفحه قبل" onClick={() => window.history.length > 1 ? router.back() : router.push("/")}>بازگشت<ArrowLeft size={16} aria-hidden/></Button></div>}
        {navigating ? <div><h1 className="text-xl font-bold">{destination}</h1><LoadingState/></div> : children}
      </main>
      <WorkspaceFooter/>
    </div>
    <dialog id="workspace-search" ref={search} aria-labelledby="search-title" className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl border border-border bg-card p-6 text-foreground shadow-xl backdrop:bg-slate-950/50">
      <div className="mb-4 flex items-center justify-between"><h2 id="search-title" className="font-bold">رفتن به بخش‌ها</h2><Button variant="ghost" onClick={() => search.current?.close()} aria-label="بستن جستجو"><X size={20}/></Button></div>
      <label htmlFor="global-search" className="sr-only">نام بخش</label><input id="global-search" maxLength={100} autoFocus value={query} onChange={e => setQuery(e.target.value)} className="mb-4 min-h-12 w-full rounded-xl border border-border px-3" placeholder="نام بخش را بنویسید..."/>
      <div className="mb-4 space-y-3 border-b border-border pb-4"><SearchResults query={query} onNavigate={() => search.current?.close()}/></div>
      {sectionResults.map(n => <Link key={n.href} onClick={() => search.current?.close()} href={n.href} className="flex min-h-12 items-center justify-between rounded-lg px-3 hover:bg-muted">{n.label}<ArrowUpLeft size={18}/></Link>)}
      {!sectionResults.length && <p className="py-6 text-center text-sm text-muted-foreground">بخشی با این نام پیدا نشد.</p>}
    </dialog>
  </div>;
}
