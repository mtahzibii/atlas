import { describe, expect, it, vi } from "vitest";
import { nextSort, sortDirection } from "@/lib/list-sort";
import { customerListOrder } from "@/modules/customers/queries";

it("toggles directions and starts a different column in ascending order", () => {
  expect(nextSort("", "units")).toBe("units.asc");
  expect(nextSort("units.asc", "units")).toBe("units.desc");
  expect(nextSort("units.desc", "units")).toBe("units.asc");
  expect(nextSort("orders.asc", "units")).toBe("units.asc");
  expect(sortDirection("other.desc", "units")).toBeUndefined();
  expect(customerListOrder("units.desc")).toEqual([
    { productionUnits: { _count: "desc" } }, { name: "asc" }, { id: "asc" },
  ]);
});

vi.mock("@/modules/auth/service", () => ({ requireActor: async () => ({}) }));

describe.runIf(process.env.ATLAS_SORT_DB_TEST === "1")("read-only database sorting", () => {
  it.each(["orders","units"])("loads the default %s summary with empty filters",async kind=>{
    const { GET } = await import("@/app/api/production/[[...path]]/route");
    const request=new Request("http://localhost:3000/api/production/"+kind+
      "?view=summary&productionId=&q=&customerId=&productModelId=&purposeId=&status=&sort=&page=1&pageSize=10");
    const response=await GET(request,{params:Promise.resolve({path:[kind]})});
    expect(response.status).toBe(200);
    const {items,total}=await response.json();
    expect(items).toHaveLength(Math.min(10,total));
    if(kind==="units"){
      const ids=items.map((item:{identifierSequence:number})=>item.identifierSequence);
      expect(ids).toEqual([...ids].sort((a,b)=>b-a));
    }
  },60000);

  it.each(["asc", "desc"])("orders complete pages %s", async direction => {
    const { getDb } = await import("@/lib/db");
    const { listProduction } = await import("@/modules/production/service");
    const { listTestedParts } = await import("@/modules/tested-parts/service");
    const check = (numbers: number[]) => {
      expect(numbers).toEqual([...numbers].sort((a,b) => direction === "asc" ? a-b : b-a));
    };
    const pages = [];
    for (const page of [1, 2]) {
      const { items } = await listProduction("units", { page, sort: "productionId." + direction }, false, true);
      pages.push(...items);
    }
    expect(new Set(pages.map(row => row.id)).size).toBe(pages.length);
    check(pages.map(row => "identifierSequence" in row ? row.identifierSequence : NaN));
    const orders = await listProduction("orders", { sort: "unitCount." + direction }, false, true);
    check(orders.items.map(row => "unitCount" in row ? row.unitCount : NaN));
    await listProduction("orders", { sort: "orderNumber." + direction }, false, true);
    for (const field of ["orders", "units", "customerCode"]) {
      const customers = await getDb().customer.findMany({
        orderBy: customerListOrder(field + "." + direction), take: 20,
        select: { _count: { select: { productionUnits: true, productionOrders: true } } },
      });
      if (field !== "customerCode") check(customers.map(c => field === "orders" ? c._count.productionOrders : c._count.productionUnits));
    }
    const parts = await listTestedParts({ sort: "productionId." + direction });
    check(parts.items.flatMap(p => p.installedUnit ? [p.installedUnit.identifierSequence] : []));
  }, 60000);

  it("keeps the default device pages identical to explicit descending order", async()=>{
    const {listProduction}=await import("@/modules/production/service");
    for(const page of [1,2,10000]){
      const normal=await listProduction("units",{page},false,true);
      const explicit=await listProduction("units",{page,sort:"productionId.desc"},false,true);
      expect(normal).toEqual(explicit);
    }
  },60000);

  it("matches active order summaries against full records, including cancellations", async()=>{
    const {listProduction}=await import("@/modules/production/service");
    for(const page of [1,2,10000]){
      const full=await listProduction("orders",{page});
      const summary=await listProduction("orders",{page},false,true);
      const comparable=(result:typeof full)=>result.items.map(row=>{
        if(!("unitCount" in row))throw Error("Expected an order");
        return [row.id,row.number,row.createdAt,row.priority,row.customer?.name,row.purpose.name,
          row.status,row.unitCount,[...row.productModels].sort()];
      });
      expect(summary.total).toBe(full.total);
      expect(comparable(summary)).toEqual(comparable(full));
    }
  },60000);
});
