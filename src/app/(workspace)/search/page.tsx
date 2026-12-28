import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CustomersWorkspace } from "@/modules/customers/workspace";
import { DocumentWorkspace } from "@/modules/documents/workspace";
import { ProductionWorkspace } from "@/modules/production/workspace";
import { SearchResults } from "@/modules/search/results";
import { SearchWorkspace } from "@/modules/search/workspace";
import { TestedPartsWorkspace } from "@/modules/tested-parts/workspace";
import type { Query } from "@/modules/customers/tables";

const scopes = {
  all: "همه بخش‌ها",
  units: "دستگاه‌ها",
  customers: "مشتریان",
  orders: "سفارش‌های تولید",
  "tested-parts": "قطعات تست‌شده",
  documents: "مستندات",
};
type Scope = keyof typeof scopes;
const deviceFilters = ["customerId", "productModelId", "partModelId", "purposeId", "createdById", "performedById",
  "approvedById", "family", "stepKey", "status", "from", "to", "hasDocument", "sort", "direction"];

export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const params = await searchParams;
  const initial = Object.fromEntries(Object.entries(params).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  const scope = Object.hasOwn(scopes, initial.scope) ? initial.scope as Scope : deviceFilters.some(key => initial[key]) ? "units" : "all";
  const q = (initial.q ?? "").trim().slice(0, 100).replace(/[\x00]/g, "");

  return <section className="min-w-0 space-y-5">
    <h1 className="text-2xl font-bold">جستجوی سراسری و پیشرفته</h1>
    <nav aria-label="نوع نتیجه جستجو" className="atlas-section-nav">
      {Object.entries(scopes).map(([key, label]) => <Button key={key} asChild variant={scope === key ? "default" : "ghost"}>
        <Link aria-current={scope === key ? "page" : undefined} href={`/search?${new URLSearchParams({ scope: key, ...(q ? { q } : {}) })}`}>{label}</Link>
      </Button>)}
    </nav>
    {scope === "all" && <>
      <form method="get" action="/search" key={q} className="panel atlas-filter flex flex-wrap items-end gap-3 p-4">
        <input type="hidden" name="scope" value="all"/>
        <div className="grid grow gap-1">
          <label htmlFor="global-query">جستجو در همه بخش‌ها</label>
          <Input id="global-query" name="q" defaultValue={q} minLength={2} maxLength={100} required
            placeholder="نام مشتری، شماره سفارش، شناسه دستگاه، سریال یا عنوان سند"/>
        </div>
        <Button type="submit">جستجو</Button>
        {q && <Button asChild variant="reset"><Link href="/search">پاک کردن</Link></Button>}
      </form>
      {q && <SearchResults query={q} layout="page"/>}
    </>}
    {scope === "units" && <SearchWorkspace/>}
    {scope === "customers" && <CustomersWorkspace params={params} embedded/>}
    {scope === "orders" && <ProductionWorkspace kind="orders" report embedded/>}
    {scope === "tested-parts" && <TestedPartsWorkspace report embedded/>}
    {scope === "documents" && <DocumentWorkspace embedded/>}
  </section>;
}
