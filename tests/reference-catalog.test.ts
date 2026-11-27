import { describe, expect, it } from "vitest";
import { curateReferenceCatalog, loadReferenceCatalog } from "../src/modules/catalog/reference-data";
import { inspectImport } from "../src/modules/catalog/excel";

describe("authorized source catalog bootstrap", () => {
  it("loads known source rows and leaves unknown models and quantities for the admin", async () => {
    const result = await loadReferenceCatalog();
    expect(result.plan.products).toHaveLength(26);
    expect(new Set(result.plan.rows.map(r => r.productPartNumber).filter(Boolean)).size).toBe(14);
    expect(result.withoutList).toHaveLength(12);
    expect(result.plan.rows.every(r => r.partNumber && r.name && r.quantity >= 0 && !/[*?]/.test(r.partNumber))).toBe(true);
    expect(result.plan.rows.some(r => r.variable)).toBe(false);
    expect(result.plan.rows.some(r => r.productPartNumber === "PBA-A080" && r.category === "Chassis")).toBe(false);
    expect(result.omitted.some(r => r.product === "PBH-B050" && r.category === "SSD for Data / Cache")).toBe(true);
    expect(inspectImport(result.plan).issues.filter(i => i.severity === "error")).toEqual([]);
    const row = result.plan.rows.find(r => r.productPartNumber === "PDT-A150" && r.category === "RAM");
    expect(row?.quantity).toBe(2); // Do not substitute the marketing description's RAM count.
    expect(result.plan.products.find(p => p.partNumber === "PBH-B080")?.controllerModel).toBe("Broadcom 9361");
  }, 30000);

  it("drops an incomplete alternative without losing the known primary component", async () => {
    const { plan } = await loadReferenceCatalog();
    const copy = structuredClone(plan), row = copy.rows.find(r => !!r.productPartNumber)!;
    row.alternativePartNumber = "UNKNOWN*"; row.alternativeName = "";
    const result = curateReferenceCatalog(copy);
    expect(result.plan.rows.find(r => r.source === row.source)?.partNumber).toBe(row.partNumber);
    expect(result.plan.rows.find(r => r.source === row.source)?.alternativePartNumber).toBe("");
    expect(result.omitted.some(r => r.source === row.source)).toBe(true);
  }, 30000);
});
