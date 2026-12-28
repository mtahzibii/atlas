import { expect, it } from "vitest";
import {activeCustomers} from "@/modules/customers/active-list";
import {customerFilters} from "@/modules/customers/queries";
import {getDb} from "@/lib/db";
import {removalInTransaction} from "@/modules/production/removal";

it.runIf(process.env.ATLAS_REMOVAL_TEST==="1").each(["units","orders","customers"] as const)(
  "checks admin removal of %s and rolls the entire transaction back",async(kind)=>{
    const db=getDb();
    const admin=await db.user.findUniqueOrThrow({where:{username:"admin"}});
    const unit=await db.productionUnit.findFirstOrThrow({where:{identifierSequence:522}});
    const id=kind==="units"?unit.id:kind==="orders"?unit.orderId:unit.customerId!;
    const target={kind,id};
    const rollback=new Error("intentional test rollback");
    await expect(db.$transaction(async tx=>{
      await expect(removalInTransaction(tx,"not-admin",target)).rejects.toMatchObject({status:403});
      const preview=await removalInTransaction(tx,admin.id,target);
      expect(preview.units).toContain(522);
      await expect(removalInTransaction(tx,admin.id,{...target,confirmation:"0".repeat(64)})).rejects.toMatchObject({status:409});
      expect(await tx.productionUnit.count({where:{id:unit.id}})).toBe(1);
      await removalInTransaction(tx,admin.id,{...target,confirmation:preview.token});
      expect(await tx.productionUnit.findUnique({where:{id:unit.id}})).toBeNull();
      expect(await tx.productionOrder.count({where:{id:unit.orderId}})).toBe(kind==="units"?1:0);
      expect(await tx.customer.count({where:{id:unit.customerId!}})).toBe(kind==="customers"?0:1);
      const customers=await activeCustomers(tx,customerFilters({}),"units.asc",0,200);
      const counts=customers.map(c=>c._count.productionUnits);
      expect(counts).toEqual([...counts].sort((a,b)=>a-b));
      expect(await tx.auditEvent.count({where:{entityId:id,action:"ADMIN_SOFT_DELETE"}})).toBeGreaterThan(0);
      throw rollback;
    },{timeout:30000,isolationLevel:"Serializable"})).rejects.toBe(rollback);
    expect(await db.productionUnit.findUnique({where:{id:unit.id}})).toBeTruthy();
  },60000);
