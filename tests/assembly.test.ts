import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { assertEntry, assertWritable, basePlan, extraRowKey, installSchema, modelAllowed, planSchema, type PlanRow } from "../src/modules/assembly/policy";
import {modelDisplay,exactLomModel} from "../src/modules/assembly/model-display";
const categoryId = randomUUID(), model = { id: randomUUID(), categoryId }, alternate = { id: randomUUID(), categoryId };
const row: PlanRow = { key: "bom-0", categoryId, partModelId: model.id, quantity: 4, optional: false, variable: false, alternativeIds: [alternate.id], notes: "", categoryName: "RAM", serialPolicy: "REQUIRED", requiresTest: true, partName: "DDR4", partNumber: "RAM-01", alternatives: [] };
const entry = { rowKey: row.key, slot: 0, partModelId: model.id, serial: "SERIAL-1" };
describe("LOM model display",()=>{
  const spec="Broadcom 9361 Raid Controller";
  const raid={...row,variable:true,partModelId:null,partName:"",partNumber:"",notes:spec+" · توضیح"};
  const catalog={...model,name:spec,partNumber:"9361"};
  it("uses the PBH-050 technical specification without editorial notes",()=>{
    expect(modelDisplay(raid)).toEqual({name:spec,number:"—"});
    expect(modelDisplay(row).name).toBe("DDR4");
    expect(modelDisplay(raid,{partName:"Installed",partNumber:"8i"})).toEqual({name:"Installed",number:"8i"});
  });
  it("only preselects a unique exact model from the same category",()=>{
    expect(exactLomModel(raid,[catalog])).toBe(catalog);
    expect(exactLomModel(raid,[catalog,{...catalog,id:alternate.id}])).toBeUndefined();
    expect(exactLomModel(raid,[{...catalog,name:spec+" 8i"},{...catalog,categoryId:"other"}])).toBeUndefined();
  });
});
describe("M5 slot and serial policies", () => {
  it("generates valid distinct addition keys without requiring a secure-origin randomUUID", () => { const key = extraRowKey(); expect(key).toMatch(/^extra-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/); expect(extraRowKey()).not.toBe(key); expect(planSchema.safeParse({ expectedRevision: 0, rows: [{ ...row, key }], reason: "add a part" }).success).toBe(true); });
  it("retains immutable BOM rows while assigning stable slot keys", () => { const plan = basePlan([row]); expect(plan[0].key).toBe("bom-0"); plan[0].quantity = 8; expect(row.quantity).toBe(4); });
  it("accepts declared alternatives and category-compatible variable models", () => { expect(modelAllowed(row, alternate)).toBe(true); expect(modelAllowed(row, { ...model, id: randomUUID() })).toBe(false); expect(modelAllowed({ ...row, variable: true }, { ...model, id: randomUUID() })).toBe(true); expect(modelAllowed({ ...row, variable: true }, { ...model, categoryId: randomUUID() })).toBe(false); });
  it("rejects out-of-plan slots and missing required serials", () => { expect(() => assertEntry(row, { ...entry, slot: 4 }, model)).toThrow(); expect(() => assertEntry(row, { ...entry, serial: "" }, model)).toThrow(); expect(() => assertEntry(row, entry, model)).not.toThrow(); });
  it("accepts optional/no serial entries and prohibits serials for NONE", () => { expect(() => assertEntry({ ...row, serialPolicy: "OPTIONAL" }, { ...entry, serial: "" }, model)).not.toThrow(); expect(() => assertEntry({ ...row, serialPolicy: "NONE" }, { ...entry, serial: "" }, model)).not.toThrow(); expect(() => assertEntry({ ...row, serialPolicy: "NONE" }, entry, model)).toThrow(); });
  it("normalizes scanned serials before detecting duplicate batch entries", () => { expect(installSchema.safeParse({ expectedRevision: 0, entries: [entry, { ...entry, slot: 1, serial: "serial-1" }] }).success).toBe(false); expect(installSchema.safeParse({ expectedRevision: 0, entries: [entry, { ...entry, serial: "OTHER" }] }).success).toBe(false); expect(installSchema.parse({ expectedRevision: 0, entries: [{ ...entry, serial: "serial-1" }] }).entries[0].serial).toBe("SERIAL-1"); });
  it("allows multiple anonymous parts while validating integral counts", () => { expect(installSchema.safeParse({ expectedRevision: 0, entries: [{ ...entry, serial: "" }, { ...entry, serial: "", slot: 1 }] }).success).toBe(true); expect(installSchema.safeParse({ expectedRevision: 0, entries: [{ ...entry, slot: 0.5 }] }).success).toBe(false); expect(planSchema.safeParse({ expectedRevision: 0, rows: [{ ...row, quantity: 1.5 }], reason: "change" }).success).toBe(false); });
  it("requires distinct plan keys and a documented change", () => { expect(planSchema.safeParse({ expectedRevision: 0, rows: [row, row], reason: "change" }).success).toBe(false); expect(planSchema.safeParse({ expectedRevision: 0, rows: [row], reason: "" }).success).toBe(false); });
});
describe("M5 post-completion replacement rules", () => {
  it("permits initial entry and correction before warehouse", () => { for (const action of ["INSTALL", "CORRECT"]) expect(() => assertWritable("IN_PRODUCTION", action, false)).not.toThrow(); });
  it("requires replacement after warehouse including returned units", () => { for (const status of ["WAREHOUSE", "DELIVERED", "RETURNED"]) for (const action of ["INSTALL", "CORRECT"]) expect(() => assertWritable(status, action, true)).toThrow(); });
  it("permits documented replacement/removal and plan approval after delivery", () => { for (const action of ["REPLACE", "REMOVE", "PLAN"]) expect(() => assertWritable("DELIVERED", action, true)).not.toThrow(); });
  it("stops writes on paused or cancelled devices", () => { for (const status of ["PAUSED", "CANCELLED"]) for (const action of ["INSTALL", "CORRECT", "REPLACE", "REMOVE", "PLAN"]) expect(() => assertWritable(status, action, false)).toThrow(); });
});
