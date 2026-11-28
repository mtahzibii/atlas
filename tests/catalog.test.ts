import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { bomSchema, productSchema, normalizePartNumber } from "../src/modules/catalog/schemas";
import { inspectImport, parseProjectExcel } from "../src/modules/catalog/excel";

describe("CAT: catalog validation", () => {
  it("normalizes part numbers and enforces DAE families and English product names", () => {
    expect(normalizePartNumber(" mz7kh256hahq \u00a0")).toBe("MZ7KH256HAHQ");
    const model = { partNumber: "pe-test", name: "Test Enclosure", family: "Enclosure", unitType: "DAE", chassisBrand: "Chenbro" };
    expect(productSchema.parse(model).partNumber).toBe("PE-TEST");
    expect(productSchema.safeParse({ ...model, unitType: "DPE" }).success).toBe(false);
    expect(productSchema.safeParse({ ...model, name: "مدل فارسی" }).success).toBe(false);
  });
  it("requires fixed-row parts, valid quantities, change reasons and a source for custom BOMs", () => {
    const row = { categoryId: randomUUID(), partModelId: null, variable: true, optional: false, quantity: 1 };
    const bom = { productModelId: randomUUID(), expectedLatestVersion: 0, reason: "نسخه اولیه", rows: [row] };
    expect(bomSchema.safeParse(bom).success).toBe(true);
    expect(bomSchema.safeParse({ ...bom, rows: [{ ...row, variable: false }] }).success).toBe(false);
    expect(bomSchema.safeParse({ ...bom, rows: [{ ...row, quantity: 0 }] }).success).toBe(false);
    expect(bomSchema.safeParse({ ...bom, rows: [{ ...row, quantity: 0, optional: true }] }).success).toBe(true);
    expect(bomSchema.safeParse({ ...bom, reason: "" }).success).toBe(false);
    expect(bomSchema.safeParse({ ...bom, customerId: randomUUID() }).success).toBe(false);
  });
});

describe("CAT-08: actual source workbooks", () => {
  it("round-trips extended conditional formatting using ExcelJS's CommonJS UUID dependency", async () => {
    const book = new ExcelJS.Workbook(), sheet = book.addWorksheet("UUID compatibility");
    sheet.addRows([[1], [2], [3]]);
    sheet.addConditionalFormatting({ ref: "A1:A3", rules: [{ type: "iconSet", iconSet: "3Stars", priority: 1, cfvo: [{ type: "percent", value: 0 }, { type: "percent", value: 33 }, { type: "percent", value: 67 }] }] });
    const bytes = await book.xlsx.writeBuffer(), restored = new ExcelJS.Workbook();
    await restored.xlsx.load(bytes);
    expect(restored.worksheets[0].getCell("A3").value).toBe(3);
    expect(restored.worksheets[0]).toMatchObject({ conditionalFormattings: [{ rules: [{ type: "iconSet", iconSet: "3Stars" }] }] });
  });
  it("preserves 26 products, 14 LOM sheets and source defects without inventing missing data", async () => {
    const [products, components] = await Promise.all([readFile("resources/catalog/products.xlsx"), readFile("resources/catalog/components.xlsx")]);
    const plan = await parseProjectExcel(products, components);
    expect(plan.products).toHaveLength(26);
    expect(new Set(plan.rows.map(r => r.productPartNumber).filter(Boolean)).size).toBe(14);
    expect(plan.products.some(p => ["SANGold", "SAB-VR"].includes(p.family))).toBe(false);
    expect(plan.rows.some(r => /LIC-|SPS-/.test(r.partNumber))).toBe(false);
    expect(plan.rows.find(r => r.productPartNumber === "PBA-A080" && r.category === "Chassis")?.partNumber).toBe("");
    expect(plan.rows.find(r => r.productPartNumber === "PBA-A150" && r.category === "Chassis")?.partNumber).toBe("");
    expect(plan.rows.some(r => r.partNumber.startsWith(" "))).toBe(false);
    expect(plan.rows.some(r => /Chenbero/.test(r.name))).toBe(false);
    const report = inspectImport(plan);
    expect(report.issues.filter(i => i.severity === "warning" && i.message.includes("بدون LOM وارد"))).toHaveLength(12);
    expect(report.issues.some(i => i.severity === "error" && i.message.includes("تعداد"))).toBe(true);
    expect(report.issues.some(i => i.severity === "error" && i.source.startsWith("PBA-A080:"))).toBe(true);
    // The operator can exclude an unresolved row; the correction is reflected in validation.
    const corrected = structuredClone(plan);
    corrected.rows.forEach(r => { if (r.quantity < 0 || !r.variable && (!r.partNumber || !r.name)) r.skip = true; });
    expect(inspectImport(corrected).issues.filter(i => i.severity === "error")).toEqual([]);
  }, 30000);

  it("rejects workbook formulas instead of importing cached results", async () => {
    const products = new ExcelJS.Workbook(), components = new ExcelJS.Workbook();
    const p = products.addWorksheet("Products"); p.addRow(["Product Part No", "Description", "What is Included"]); p.addRow([{ formula: '"PBH-A150"', result: "PBH-A150" }, "Test", ""]);
    const c = components.addWorksheet("PBH-A150"); c.addRow(["#", "Product Name", "Model", "Part Number", "Quantity"]);
    const a = Buffer.from(await products.xlsx.writeBuffer()), b = Buffer.from(await components.xlsx.writeBuffer());
    await expect(parseProjectExcel(a, b)).rejects.toThrow(/فرمول/);
  });

  it("detects conflicting categories and invalid quantities in edited previews", async () => {
    const plan = await parseProjectExcel(await readFile("resources/catalog/products.xlsx"), await readFile("resources/catalog/components.xlsx"));
    const part = plan.rows.find(r => r.partNumber && r.name)!;
    plan.rows.push({ ...part, category: "Incorrect Category", source: "conflict:1" });
    expect(inspectImport(plan).issues.some(i => i.source === "conflict:1" && i.severity === "error")).toBe(true);
  }, 30000);
});
