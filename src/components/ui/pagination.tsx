"use client";
import { SearchSelect } from "@/components/search-select";

import { Children, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { persianDigits } from "@/lib/date";
import { defaultPageSize, pageSizes, readPageSize, type PageSize } from "@/lib/pagination";

type PageInfo = { page: number; total: number; size: PageSize; disabled?: boolean };
type Controls = { onPageChange?: (page: number) => void; onSizeChange: (size: PageSize) => void };

export function pageWindow(page:number,last:number): (number|"gap")[] {
  if(last<=7) return Array.from({length:last},(_,i)=>i+1);
  if(page<=4) return [1,2,3,4,5,"gap",last];
  if(page>=last-3) return [1,"gap",last-4,last-3,last-2,last-1,last];
  return [1,"gap",page-1,page,page+1,"gap",last];
}

export function TablePagination({ page, total, size, disabled, onPageChange, onSizeChange, href }: PageInfo & Controls & { href?: (page: number) => string }) {
  if(page===1 && total===0)return null;
  const last = Math.max(1, Math.ceil(total / size));
  const first = total && page <= last ? (page - 1) * size + 1 : 0;
  const end = first ? Math.min(page * size, total) : 0;
  function control(target:number,label:string,content:ReactNode,key:string,arrow=false){
    const current=!arrow && page===target;
    const unavailable=!!disabled||target<1||target>last;
    const props={
      "aria-label":label, "aria-current":current?"page" as const:undefined,
      className:"atlas-page-number", title:label
    };
    return href&&!unavailable&&!current
      ? <Link {...props} key={key} href={href(target)} scroll={false} prefetch={false}>{content}</Link>
      : <button {...props} key={key} type="button" disabled={unavailable||current} onClick={()=>onPageChange?.(target)}>{content}</button>;
  }
  return (
    <nav aria-label="صفحه‌بندی جدول" className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border pt-3 text-xs print:hidden">
      <div className="flex items-center gap-2 text-muted-foreground [&_button]:min-h-9 [&_button]:min-w-16">
        تعداد در هر صفحه
        <SearchSelect label="تعداد در هر صفحه" hideLabel compactOptions disabled={disabled}
          value={String(size)} onChange={v=>onSizeChange(readPageSize(v))}
          options={pageSizes.map(option=>({value:String(option),label:persianDigits(option)}))}/>
      </div>
      <span className="order-first w-full text-xs text-muted-foreground sm:order-none sm:w-auto" aria-live="polite">
        {first > 0 ? `نمایش ${persianDigits(first)} تا ${persianDigits(end)} از ${persianDigits(total)} مورد` : "ردیفی برای نمایش نیست"} · صفحه {persianDigits(page)} از {persianDigits(last)}
      </span>
      <div dir="ltr" className="atlas-page-strip">
        {control(Math.min(page-1,last),"صفحه قبل",<ChevronLeft size={14} aria-hidden/>,"prev",true)}
        {pageWindow(Math.min(page,last),last).map((value,index)=>value==="gap"
          ? <span key={"gap-"+index} aria-hidden className="atlas-page-gap">…</span>
          : control(value,"صفحه "+persianDigits(value),persianDigits(value),String(value)))}
        {control(page+1,"صفحه بعد",<ChevronRight size={14} aria-hidden/>,"next",true)}
      </div>
    </nav>
  );
}

export function UrlPagination({ base, query, ...info }: PageInfo & { base: string; query: string }) {
  const router = useRouter();
  function url(page: number, size: PageSize) {
    const params = new URLSearchParams(query);
    params.set("page", String(page));
    params.set("pageSize", String(size));
    return base + "?" + params.toString();
  }
  return <TablePagination {...info} href={page => url(page, info.size)}
    onSizeChange={size => router.push(url(1, size), { scroll: false })}/>;
}

export function PaginatedTable({ head, rows, empty, className, showAll=false }: { showAll?:boolean; head: ReactNode; rows: ReactNode; empty?: ReactNode; className?: string }) {
  const [offsetPage, setPage] = useState(1);
  const [size, setSize] = useState<PageSize>(defaultPageSize);
  const items = Children.toArray(rows);
  const page = Math.min(offsetPage, Math.max(1, Math.ceil(items.length / size)));
  return <>
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="جدول اطلاعات">
      <table className={className ?? "w-full text-right text-sm"}>
        {head}
        <tbody>{items.length ? showAll ? items : items.slice((page - 1) * size, page * size) : empty}</tbody>
      </table>
    </div>
    {!showAll && <TablePagination page={page} total={items.length} size={size} onPageChange={setPage}
      onSizeChange={value => { setSize(value); setPage(1); }}/> }
  </>;
}
