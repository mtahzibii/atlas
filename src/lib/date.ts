import { format, isValid, parse } from "date-fns-jalali";
import { z } from "zod";
// NFR-01: display Tehran time without depending on the host timezone.
export function persianDigits(value: string | number) { return String(value).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]); }
export function latinDigits(value: string) { return value.replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, d => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))); }
export function jalaliDate(utc: Date | string) {
  return new Intl.DateTimeFormat("fa-IR", { timeZone: "Asia/Tehran", year: "numeric", month: "long", day: "numeric" }).format(new Date(utc));
}
// Date-only inputs become UTC midnight; event timestamps remain actual UTC instants.
export const jalaliInput = z.string().transform(latinDigits).refine(value => {
  if (!/^\d{4}\/\d{2}\/\d{2}$/.test(value)) return false;
  const date = parse(value, "yyyy/MM/dd", new Date(2000, 0, 1));
  return isValid(date) && format(date, "yyyy/MM/dd") === value;
}, "تاریخ معتبر با قالب ۱۴۰۵/۰۹/۰۵ وارد کنید.").transform(value => {
  const date = parse(value, "yyyy/MM/dd", new Date(2000, 0, 1));
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
});
