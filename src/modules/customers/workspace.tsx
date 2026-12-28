import { CustomerActions } from "./actions";
import { CustomerWebsite } from "./website";
import { FilterSummary } from "@/components/ui/filter-summary";
import { detailHref, listHref } from "@/lib/list-navigation";
import { UrlPagination } from "@/components/ui/pagination";
import { readPageSize } from "@/lib/pagination";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ExportButtons } from "@/components/export-buttons";
import { persianDigits } from "@/lib/date";
import { getDb } from "@/lib/db";
import { currentActor } from "@/modules/auth/service";
import { CustomerTable, pageNumber, type Query } from "@/modules/customers/tables";
import { customerPage } from "./active-list";
import { customerFilters } from "@/modules/customers/queries";


export async function CustomersWorkspace({ params, embedded = false }: { params: Query; embedded?: boolean }) {
  const actor=await currentActor();
  if (!actor) redirect("/login");
  const base = embedded ? "/search" : "/customers";
  const scope: Record<string, string> = embedded ? { scope: "customers" } : {};
  const reset = embedded ? "/search?scope=customers" : base;
  const filters=customerFilters({q:params.q});
  const { q } = filters;
  const sort = typeof params.sort === "string" ? params.sort : "";
  const page = pageNumber(params.page);
  const pageSize = readPageSize(params.pageSize);
  const db = getDb();
  const {customers,total}=await customerPage(db,filters,sort,(page-1)*pageSize,pageSize);
  const applied = new URLSearchParams();
  if (sort) applied.set("sort", sort);
  if (q) applied.set("q", q);
  const listQuery = { ...scope, ...Object.fromEntries(applied) };
  const currentHref = listHref(base, new URLSearchParams({ ...listQuery, page: String(page), pageSize: String(pageSize) }));
  const pdfParams = new URLSearchParams(applied);
  pdfParams.set("kind", "customers");

  return (
    <section className="min-w-0 space-y-5">
      {!embedded && <h1 className="text-2xl font-bold">مشتریان</h1>}
      <form method="get" action={base} key={JSON.stringify([q])} className="atlas-filter panel grid items-end gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        {embedded && <input type="hidden" name="scope" value="customers"/>}
        {sort && <input type="hidden" name="sort" value={sort}/>}
        <input type="hidden" name="pageSize" value={pageSize}/>
        <div className="grid gap-1.5">
          <label htmlFor="customer-q">جستجوی مشتری</label>
          <Input id="customer-q" name="q" defaultValue={q} maxLength={100} placeholder="نام، کد، نام اختصاری یا حوزه فعالیت"/>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">اعمال فیلتر</Button>
          <Button asChild variant="reset"><Link href={reset}>پاک کردن فیلتر</Link></Button>
        </div>
      </form>
<FilterSummary filters={{ q }}/>
      <div className="panel space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">{persianDigits(total)} مشتری</p>
          <ExportButtons excelHref={`/api/customers/export?${applied}`} pdfHref={`/api/workflow/reports/pdf?${pdfParams}`}/>
        </div>
        <CustomerTable sorting={{ sort, href: currentHref, fields: { "کد مشتری": "customerCode", "سفارش‌ها": "orders", "دستگاه‌ها": "units" } }} title="فهرست مشتریان" columns={["نام مشتری", "کد مشتری", "حوزه فعالیت", "آدرس اینترنتی", "سفارش‌ها", "دستگاه‌ها", "جزئیات"]} empty="مشتری‌ای با این فیلترها پیدا نشد.">
          {customers.map(customer => (
            <tr key={customer.id}>
              <td className="font-medium">{customer.name}{customer.abbreviation && <span className="block text-xs text-muted-foreground">{customer.abbreviation}</span>}</td>
              <td><bdi>{customer.code || "—"}</bdi></td><td>{customer.activity || "—"}</td><td><CustomerWebsite website={customer.website} name={customer.name}/></td>
              <td>{persianDigits(customer._count.productionOrders)}</td><td>{persianDigits(customer._count.productionUnits)}</td>
              <td><CustomerActions id={customer.id} name={customer.name} href={detailHref("/customers/"+customer.id,currentHref)} canManage={actor.permissions.includes("catalog.manage")} canDelete={actor.roleCodes.includes("ADMIN")}/></td>
            </tr>
          ))}
        </CustomerTable>
        <UrlPagination page={page} total={total} size={pageSize} base={base} query={new URLSearchParams(listQuery).toString()}/>
      </div>
    </section>
  );
}
