import { Prisma } from "@/generated/prisma/client";
import { sortDirection } from "@/lib/list-sort";
import { customerFilters, customerListFields } from "./queries";


type CustomerRow = Prisma.CustomerGetPayload<{select:typeof customerListFields}>;

// Count and page from the same statement snapshot, including when the page is empty.
export async function customerPage(db:Prisma.TransactionClient, filters:ReturnType<typeof customerFilters>, sort:unknown, skip:number, take:number) {
  const orders=sortDirection(sort,"orders"), units=sortDirection(sort,"units"), code=sortDirection(sort,"customerCode");
  const direction=(orders??units??code)==="desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`;
  let primary=Prisma.empty;
  if (orders) primary=Prisma.sql`orders ${direction},`;
  if (units) primary=Prisma.sql`units ${direction},`;
  if (code) primary=Prisma.sql`code ${direction} NULLS LAST,`;
  const {q,status}=filters;
  const pattern="%"+q.replace(/[\\%_]/g,"\\$&")+"%";
  const [page]=await db.$queryRaw<{customers:CustomerRow[];total:number}[]>(Prisma.sql`
    WITH matches AS (
      SELECT id,name,code,abbreviation,activity,website,active FROM "Customer"
      WHERE "deletedAt" IS NULL
      ${status?Prisma.sql`AND active=${status==="active"}`:Prisma.empty}
      ${q?Prisma.sql`AND (name ILIKE ${pattern} OR code ILIKE ${pattern} OR abbreviation ILIKE ${pattern} OR activity ILIKE ${pattern})`:Prisma.empty}
    ), counted AS (
      SELECT c.*, coalesce(o.orders,0) AS orders, coalesce(u.units,0) AS units
      FROM matches c
      LEFT JOIN (SELECT "customerId",count(*) AS orders FROM "ProductionOrder"
                 WHERE "deletedAt" IS NULL GROUP BY "customerId") o ON o."customerId"=c.id
      LEFT JOIN (SELECT "customerId",count(*) AS units FROM "ProductionUnit"
                 WHERE "deletedAt" IS NULL GROUP BY "customerId") u ON u."customerId"=c.id
      ORDER BY ${primary} name,id OFFSET ${skip} LIMIT ${take}
    )
    SELECT (SELECT count(*)::int FROM matches) AS total,
      coalesce(json_agg(json_build_object(
        'id',id,'name',name,'code',code,'abbreviation',abbreviation,'activity',activity,'website',website,'active',active,
        '_count',json_build_object('productionOrders',orders,'productionUnits',units)
      ) ORDER BY ${primary} name,id), '[]'::json) AS customers
    FROM counted`);
  return page;
}

export async function activeCustomers(tx:Prisma.TransactionClient, filters:ReturnType<typeof customerFilters>, sort:unknown, skip:number, take:number) {
  return (await customerPage(tx,filters,sort,skip,take)).customers;
}
