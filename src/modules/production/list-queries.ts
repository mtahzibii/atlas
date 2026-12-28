import type { Prisma } from "@/generated/prisma/client";

type DB = Prisma.TransactionClient;
type Named = { name: string };
type Option = Named & { id: string };

// One statement snapshot per request. Never share permissions or results across users.
export async function filterOptions(db: DB) {
  const [options] = await db.$queryRaw<{
    customers: Option[]; products: {id:string; partNumber:string; family:string}[]; purposes: Option[];
  }[]>`
    SELECT
      array_to_json(ARRAY(SELECT json_build_object('id',id,'name',name) FROM "Customer"
            WHERE "deletedAt" IS NULL ORDER BY name)) AS customers,
      array_to_json(ARRAY(SELECT json_build_object('id',id,'partNumber',"partNumber",'family',family)
            FROM "ProductModel" ORDER BY "partNumber")) AS products,
      array_to_json(ARRAY(SELECT json_build_object('id',id,'name',name) FROM "ProductionPurpose" ORDER BY name)) AS purposes`;
  return options;
}

// Only the unfiltered default sort uses these page-first joins. Filters, custom
// ordering and full exports keep the existing Prisma paths. Raw SQL must
// explicitly apply the same soft-delete predicate as the Prisma extension.
type UnitRow = {
  id:string; identifier:string; identifierSequence:number; status:string; customerSerial:string|null;
  productSnapshot:Prisma.JsonValue; customer:Named|null; purpose:Named;
  currentOrder:{id:string;number:string}|null;
};
export function defaultUnits(db:DB, skip:number, take:number) {
  return db.$queryRaw<UnitRow[]>`
    SELECT u.id,u.identifier,u."identifierSequence",u.status,u."customerSerial",u."productSnapshot",
      CASE WHEN c.id IS NOT NULL THEN json_build_object('name',c.name) END AS customer,
      json_build_object('name',p.name) AS purpose,
      CASE WHEN o.id IS NOT NULL THEN json_build_object('id',o.id,'number',o.number) END AS "currentOrder"
    FROM (SELECT id,identifier,"identifierSequence",status,"customerSerial","productSnapshot",
                 "customerId","purposeId","currentOrderId"
          FROM "ProductionUnit" WHERE "deletedAt" IS NULL
          ORDER BY "identifierSequence" DESC,id LIMIT ${take} OFFSET ${skip}) u
    LEFT JOIN "Customer" c ON c.id=u."customerId" AND c."deletedAt" IS NULL
    JOIN "ProductionPurpose" p ON p.id=u."purposeId"
    LEFT JOIN "ProductionOrder" o ON o.id=u."currentOrderId" AND o."deletedAt" IS NULL
    ORDER BY u."identifierSequence" DESC,u.id`;
}

type OrderRow = {
  id:string; number:string; priority:string; createdAt:Date; customer:(Named & {code:string|null})|null;
  purpose:Named; events:{id:string}[]; allocatedUnits:{status:string;productSnapshot:Prisma.JsonValue}[];
};
export function defaultOrders(db:DB, skip:number, take:number) {
  return db.$queryRaw<OrderRow[]>`
    SELECT o.id,o.number,o.priority,o."createdAt",
      CASE WHEN c.id IS NOT NULL THEN json_build_object('name',c.name,'code',c.code) END AS customer,
      json_build_object('name',p.name) AS purpose,
      array_to_json(ARRAY(SELECT json_build_object('id',e.id) FROM "ProductionEvent" e
            WHERE e."orderId"=o.id AND e."unitId" IS NULL AND e.action='ORDER_CANCEL' LIMIT 1)) AS events,
      array_to_json(ARRAY(SELECT json_build_object('status',u.status,'productSnapshot',
              json_build_object('partNumber',u."productSnapshot"->>'partNumber'))
            FROM "ProductionUnit" u WHERE u."currentOrderId"=o.id AND u."deletedAt" IS NULL
            ORDER BY u.ordinal,u.id)) AS "allocatedUnits"
    FROM (SELECT id,number,priority,"createdAt","customerId","purposeId"
          FROM "ProductionOrder" WHERE "deletedAt" IS NULL
          ORDER BY "createdAt" DESC,id LIMIT ${take} OFFSET ${skip}) o
    LEFT JOIN "Customer" c ON c.id=o."customerId" AND c."deletedAt" IS NULL
    JOIN "ProductionPurpose" p ON p.id=o."purposeId"
    ORDER BY o."createdAt" DESC,o.id`;
}
