import { describe, expect, it } from "vitest";
import { jalaliInput, jalaliDate, latinDigits } from "../src/lib/date";
describe("NFR-01: Jalali input and UTC storage", () => {
  it("converts Nowruz to UTC regardless of local timezone", () => {
    expect(jalaliInput.parse("۱۴۰۵/۰۱/۰۱").toISOString()).toBe("2026-03-21T00:00:00.000Z");
  });
  it("rejects invalid Esfand and impossible dates", () => {
    for (const value of ["۱۴۰۵/۱۲/۳۰", "1405/13/01", "1405/00/10", "1405/02/32", "1405/1/1"]) expect(jalaliInput.safeParse(value).success).toBe(false);
  });
  it("accepts a leap Esfand and normalizes Arabic digits", () => {
    expect(jalaliInput.safeParse("۱۴۰۳/۱۲/۳۰").success).toBe(true);
    expect(latinDigits("١٤٠٥/۰۹/۰۵")).toBe("1405/09/05");
  });
  it("uses Tehran date near UTC midnight", () => {
    expect(jalaliDate("2026-11-25T21:00:00Z")).toBe(jalaliDate("2026-11-26T08:00:00Z"));
  });
});
