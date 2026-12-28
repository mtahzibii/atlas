import { detailHref, listHref, safeListHref } from "@/lib/list-navigation";
import { ProductionActions } from "@/modules/production/row-actions";
import { ProductionStatus } from "@/modules/production/status-badge";
import { CustomerWebsite } from "@/modules/customers/website";
import { UrlPagination } from "@/components/ui/pagination";
import { readPageSize } from "@/lib/pagination";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { jalaliDate, persianDigits } from "@/lib/date";
import { getDb } from "@/lib/db";
import { currentActor } from "@/modules/auth/service";
import { CustomerStatus, CustomerTable, pageNumber, type Query } from "@/modules/customers/tables";

import { listProduction } from "@/modules/production/service";

const sections = { orders: "سفارش‌ها", units: "دستگاه‌ها", boms: "LOM اختصاصی" } as const;

export default async function CustomerDetailsPage({ params, searchParams }: {
  params: Promise<{id: string}>;
  searchParams: Promise<Query>;
}) {
  const [actor, { id }, query] = await Promise.all([currentActor(), params, searchParams]);
  if (!actor) redirect("/login");
  if (!z.string().uuid().safeParse(id).success) notFound();

  const section = query.tab === "units" || query.tab === "boms" ? query.tab : "orders";
  const page = pageNumber(query.page);
  const pageSize = readPageSize(query.pageSize);
  const db = getDb();
  const [customer, production, boms] = await Promise.all([
    db.customer.findUnique({
      where: { id },
      select: {
        name: true, code: true, abbreviation: true, activity: true, address: true,
        description: true, website: true, logoData: true, active: true,
        _count: { select: { productionOrders: {where:{deletedAt:null}}, productionUnits: {where:{deletedAt:null}}, boms: true } },
      },
    }),
    section === "boms" ? null : listProduction(section, { customerId: id, page, pageSize }, false, true),
    section === "boms" ? db.bomVersion.findMany({
      where: { customerId: id }, orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * pageSize, take: pageSize,
      select: { id: true, version: true, orderReference: true, createdAt: true, productModel: {select: { partNumber: true }} },
    }) : [],
  ]);
  if (!customer) notFound();
  const counts = { orders: customer._count.productionOrders, units: customer._count.productionUnits, boms: customer._count.boms };
  const root = `/customers/${id}`;
  const backToResults = safeListHref(typeof query.returnTo === "string" ? query.returnTo : null);
  const tabQuery = new URLSearchParams({ tab: section, ...(backToResults ? { returnTo: backToResults } : {}) });
  const currentHref = listHref(root, new URLSearchParams({ ...Object.fromEntries(tabQuery), page: String(page), pageSize: String(pageSize) }));
  const metadata = [
    ["کد مشتری", customer.code && <bdi>{customer.code}</bdi>],
    ["نام اختصاری", customer.abbreviation],
    ["حوزه فعالیت", customer.activity],
    ["وب‌سایت", customer.website && <CustomerWebsite website={customer.website} name={customer.name}/>],
    ["نشانی", customer.address],
  ] as const;

  return (
    <section className="min-w-0 space-y-5">
      <Button asChild variant="ghost"><Link href={backToResults ?? "/customers"}><ArrowRight size={16}/>فهرست مشتریان</Link></Button>
      <header className="panel space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {/^data:image\/(png|jpeg);base64,/.test(customer.logoData) && <img src={customer.logoData} alt="" className="size-12 shrink-0 rounded-lg border border-border object-contain"/>}
            <div className="min-w-0"><h1 className="break-words text-xl font-bold">{customer.name}</h1>{customer.code && <p className="mt-1 text-xs text-muted-foreground">کد مشتری · <bdi>{customer.code}</bdi></p>}</div>
          </div>
          <CustomerStatus active={customer.active}/>
        </div>
        <dl className="grid gap-x-6 gap-y-3 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-3">
          {metadata.map(([label, value]) => value && (
            <div key={label} className="min-w-0">
              <dt className="mb-1 text-xs text-muted-foreground">{label}</dt>
              <dd className="whitespace-pre-wrap break-words">{value}</dd>
            </div>
          ))}
          {customer.description && <div className="sm:col-span-2 lg:col-span-3">
            <dt className="mb-1 text-xs text-muted-foreground">توضیحات مشتری</dt>
            <dd className="whitespace-pre-wrap break-words leading-6">{customer.description}</dd>
          </div>}
        </dl>
      </header>
      <nav aria-label="اطلاعات مرتبط با مشتری" className="atlas-section-nav">
        {(Object.keys(sections) as (keyof typeof sections)[]).map(key => (
          <Button key={key} asChild variant={section === key ? "default" : "ghost"}>
            <Link aria-current={section === key ? "page" : undefined} href={listHref(root, new URLSearchParams({ tab: key, pageSize: String(pageSize), ...(backToResults ? { returnTo: backToResults } : {}) }))}>
              {sections[key]} <span className="rounded-full bg-muted px-1.5 text-xs text-muted-foreground">{persianDigits(counts[key])}</span>
            </Link>
          </Button>
        ))}
      </nav>
      <section className="panel min-w-0 space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">{sections[section]}</h2>
          {section === "boms" && actor.permissions.includes("catalog.manage") && <Button asChild variant="outline"><Link href="/catalog">مشاهده کاتالوگ و LOM</Link></Button>}
        </div>
        {section === "orders" && <CustomerTable title="سفارش‌های تولید" columns={["شماره سفارش", "هدف تولید", "تاریخ ثبت", "وضعیت", "تعداد دستگاه", "جزئیات"]} empty="سفارشی برای این مشتری ثبت نشده است.">
          {production?.items.map(order => "unitCount" in order ? <tr key={order.id}>
            <td><bdi>{order.number}</bdi></td><td>{order.purpose.name}</td><td>{jalaliDate(order.createdAt)}</td>
            <td><ProductionStatus order status={order.status}/></td><td>{persianDigits(order.unitCount)}</td>
            <td><ProductionActions kind="orders" id={order.id} status={order.status} name={order.number} returnTo={currentHref} canManage={actor.permissions.includes("production.manage")} canDelete={actor.roleCodes.includes("ADMIN")}/></td>
          </tr> : null)}
        </CustomerTable>}
        {section === "units" && <CustomerTable title="دستگاه‌های مشتری" columns={["شناسه تولید","شناسه دستگاه", "مدل", "سریال دستگاه", "سفارش جاری", "وضعیت", "جزئیات"]} empty="دستگاهی به این مشتری تخصیص نیافته است.">
          {production?.items.map(unit => "identifier" in unit ? <tr key={unit.id}>
            <td>{unit.identifierSequence}</td><td><bdi>{unit.identifier}</bdi></td><td><bdi>{(unit.productSnapshot as {partNumber?: string}).partNumber ?? "—"}</bdi></td>
            <td><bdi>{unit.customerSerial || "—"}</bdi></td>
            <td>{unit.currentOrder ? <Link className="text-primary underline" href={`/orders/${unit.currentOrder.id}`}><bdi>{unit.currentOrder.number}</bdi></Link> : "—"}</td>
            <td><ProductionStatus status={unit.status}/></td>
            <td><ProductionActions kind="units" id={unit.id} status={unit.status} name={unit.identifier} returnTo={currentHref} canManage={actor.permissions.includes("production.manage")} canDelete={actor.roleCodes.includes("ADMIN")}/></td>
          </tr> : null)}
        </CustomerTable>}
        {section === "boms" && <CustomerTable title="نسخه‌های LOM اختصاصی مشتری" columns={["مدل محصول", "نسخه", "مرجع سفارش", "تاریخ ثبت"]} empty="نسخه LOM اختصاصی برای این مشتری ثبت نشده است.">
          {boms.map(bom => <tr key={bom.id}>
            <td><bdi>{bom.productModel.partNumber}</bdi></td><td>{persianDigits(bom.version)}</td>
            <td><bdi>{bom.orderReference || "—"}</bdi></td><td>{jalaliDate(bom.createdAt)}</td>
          </tr>)}
        </CustomerTable>}
        <UrlPagination page={page} total={production?.total ?? counts[section]} size={pageSize} base={root} query={tabQuery.toString()}/>
      </section>
    </section>
  );
}
