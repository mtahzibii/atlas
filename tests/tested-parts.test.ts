import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { batchSchema, currentJalaliDate, listSchema, normalizeSerial, partChangeSchema, serialSchema, validateChange } from "../src/modules/tested-parts/policy";
import { attachmentName, logMime, safeLogName } from "../src/modules/tested-parts/file-policy";
import { jalaliInput } from "../src/lib/date";
import ExcelJS from "exceljs";
import { testedPartsWorkbook } from "../src/modules/tested-parts/export";
describe("TST-01/02/03/05: serial entry and batch validation", () => {
  it("normalizes scanner terminators, case, width and digits without losing leading zeros", () => {
    expect(normalizeSerial("  ab-۰۰۱۲\r\n")).toBe("AB-0012");
    expect(serialSchema.parse("ａｂ００１")).toBe("AB001");
    for (const value of ["", "A B", "A\u202eB", "A\x00B", "a".repeat(129)]) expect(serialSchema.safeParse(value).success).toBe(false);
  });
  it("rejects duplicate serials after normalization and invalid batch dates and sizes", () => {
    const batch = { partModelId: randomUUID(), testedAt: "۱۴۰۵/۰۹/۰۵", parts: [{ serial: " ab-1 ", result: "PASS" }, { serial: "AB-1", result: "FAIL" }] };
    expect(batchSchema.safeParse(batch).success).toBe(false);
    expect(batchSchema.safeParse({ ...batch, parts: [{ serial: "001", result: "PASS" }] }).success).toBe(true);
    expect(batchSchema.safeParse({ ...batch, testedAt: "۱۴۰۵/۱۳/۰۱" }).success).toBe(false);
    expect(batchSchema.safeParse({ ...batch, parts: [] }).success).toBe(false);
    expect(batchSchema.safeParse({ ...batch, parts: Array.from({ length: 501 }, (_, i) => ({ serial: String(i), result: "PASS" })) }).success).toBe(false);
  });
  it("uses the Tehran calendar day across the UTC midnight boundary", () => {
    const now = new Date("2026-11-26T22:00:00Z");
    expect(jalaliInput.parse(currentJalaliDate(now)).toISOString()).toBe("2026-11-27T00:00:00.000Z");
  });
});
describe("TST-06/08: state and serial history", () => {
  const fresh = { serial: "CPU-1", status: "FREE", result: "PASS", everInstalled: false, installedUnitId: null };
  const change = { expectedRevision: 0, reason: "اصلاح ثبت" };
  it("requires reasons and revision checks, and allows serial correction only before first install", () => {
    expect(partChangeSchema.safeParse({ expectedRevision: 0, serial: "CPU-2", reason: "" }).success).toBe(false);
    expect(() => validateChange(fresh, { ...change, serial: "CPU-2" })).not.toThrow();
    expect(() => validateChange({ ...fresh, everInstalled: true, status: "REMOVED" }, { ...change, serial: "CPU-2" })).toThrow(/اولین نصب/);
  });
  it("reserves installed and removed transitions for real production history", () => {
    expect(() => validateChange(fresh, { ...change, status: "INSTALLED" })).toThrow();
    expect(() => validateChange(fresh, { ...change, status: "REMOVED" })).toThrow();
    expect(() => validateChange({ ...fresh, status: "INSTALLED", everInstalled: true, installedUnitId: randomUUID() }, { ...change, status: "FREE" })).toThrow();
    expect(() => validateChange({ ...fresh, status: "DEFECTIVE", result: "FAIL" }, { ...change, status: "FREE" })).toThrow();
    expect(() => validateChange(fresh, { ...change, status: "QUARANTINE" })).not.toThrow();
  });
  it("validates date ranges and page bounds", () => {
    expect(listSchema.safeParse({ from: "۱۴۰۵/۰۹/۰۵", to: "۱۴۰۵/۰۹/۰۱" }).success).toBe(false);
    expect(listSchema.safeParse({ page: "0" }).success).toBe(false);
    expect(listSchema.parse({ status: "QUARANTINE", page: "2" }).page).toBe(2);
  });
});
describe("TST-04: log metadata and content", () => {
  it("removes path traversal, headers and directional controls from display names", () => {
    expect(safeLogName("../../burn.log")).toBe("burn.log");
    expect(safeLogName("C:\\temp\\burn.log")).toBe("burn.log");
    expect(safeLogName("evil\r\nname\u202e.log")).not.toMatch(/[\r\n\u202e]/);
    expect(() => safeLogName("..")).toThrow();
    expect(attachmentName("O'Brien (burn).log")).toBe("O%27Brien%20%28burn%29.log");
  });
  it("checks known file signatures and keeps unknown formats as download-only binary", () => {
    expect(logMime("result.pdf", Buffer.from("%PDF-1.7"))).toBe("application/pdf");
    expect(() => logMime("result.pdf", Buffer.from("<script>"))).toThrow();
    expect(() => logMime("result.log", Buffer.from([0, 1]))).toThrow();
    expect(logMime("result.log", Buffer.from("firmware test passed"))).toBe("text/plain");
    expect(logMime("result.bin", Buffer.from([0, 1]))).toBe("application/octet-stream");
  });
});
it("TST-07: exports RTL, Jalali dates, literal strings and leading zero serials", async () => {
  const bytes = await testedPartsWorkbook([{ serial: "0000123", testedAt: "2026-11-26T00:00:00Z", result: "PASS", status: "FREE", notes: "=SUM(1,2)", installedUnitLabel: "DPE-13", installedUnit: {identifierSequence: 13}, partModel: { name: "CPU", partNumber: "CPU-1", category: { name: "CPU" } }, batch: { code: "TST-QA" }, createdBy: { displayName: "کارشناس" } }]);
  const book = new ExcelJS.Workbook(); await book.xlsx.load(bytes);
  const sheet = book.worksheets[0]; expect(sheet.views[0].rightToLeft).toBe(true); expect(sheet.getCell("A1").text).toContain("HPDS");
  sheet.eachRow(row => row.eachCell(cell => {
    expect(cell.font).toMatchObject({ name: "Vazirmatn", size: 12 });
  }));
  expect(sheet.getCell("A5").value).toBe("0000123"); expect(sheet.getCell("A5").type).toBe(ExcelJS.ValueType.String);
  expect(sheet.getCell("L5").value).toBe(13);
  expect(sheet.getCell("K5").value).toBe("=SUM(1,2)"); expect(sheet.getCell("K5").type).toBe(ExcelJS.ValueType.String);
  expect(sheet.getCell("E5").text).toContain("۱۴۰۵"); expect(sheet.getCell("G5").value).toBe("قبول");
});
