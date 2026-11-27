"use client";
import { useState } from "react";
import { FileSpreadsheet, CheckCircle2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { persianDigits } from "@/lib/date";
import { requestJson } from "@/modules/auth/client";
import { Field } from "./catalog-workspace";
import type { ImportPlan, ImportRow, ImportIssue } from "./import-schema";
type Report = { plan: ImportPlan; issues: ImportIssue[]; hash: string };
const fieldNames = { category: "دسته", name: "نام قطعه", partNumber: "پارت‌نامبر", variable: "متغیر", optional: "اختیاری", alternativeName: "نام جایگزین", alternativePartNumber: "پارت‌نامبر جایگزین" };
async function fileBase64(file: File) {
  if (file.size > 1024 * 1024) throw new Error("حجم هر فایل باید کمتر از یک مگابایت باشد.");
  return new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(",")[1]); reader.onerror = () => reject(new Error("فایل خوانده نشد.")); reader.readAsDataURL(file); });
}
export function CatalogImportPanel({ reload }: { reload: () => Promise<void> }) {
  const [report, setReport] = useState<Report | null>(null), [validated, setValidated] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [productsFile, setProductsFile] = useState<File | null>(null), [componentsFile, setComponentsFile] = useState<File | null>(null), [query, setQuery] = useState("");
  const [result, setResult] = useState<{ alreadyImported: boolean; summary: { productsCreated: number; partsCreated: number; bomsCreated: number; bomsUnchanged: number; withoutBom: string[] } } | null>(null);
  const patchRow = (index: number, patch: Partial<ImportRow>) => { setReport(current => current && ({ ...current, plan: { ...current.plan, rows: current.plan.rows.map((row, i) => i === index ? { ...row, ...patch } : row) } })); setValidated(false); };
  async function preview(source: "project" | "upload") {
    setBusy(true); setError(""); setResult(null);
    try {
      if (source === "upload" && (!productsFile || !componentsFile)) throw new Error("هر دو فایل اکسل را انتخاب کنید.");
      const body = source === "project" ? { source } : { source, productsFile: await fileBase64(productsFile!), componentsFile: await fileBase64(componentsFile!) };
      setReport(await requestJson("/api/catalog/import/preview", "POST", body)); setValidated(true);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const errors = report?.issues.filter(i => i.severity === "error") ?? [];
  const warnings = report?.issues.filter(i => i.severity === "warning") ?? [];
  return <div className="space-y-5">
    <div className="panel space-y-5 p-5"><div className="flex items-center gap-3"><FileSpreadsheet className="text-primary"/><div><h2 className="text-lg font-bold">ورود اولیه کاتالوگ از Excel</h2><p className="mt-1 text-sm leading-7 text-muted-foreground">۱. خواندن فایل‌ها · ۲. بررسی و اصلاح · ۳. ثبت نهایی</p></div></div>
      <p className="text-sm leading-8 text-muted-foreground">دو فایل اولیه پروژه آماده‌اند. ابتدا پیش‌نمایش را ببینید؛ تا انتخاب «ثبت نهایی» داده‌ای ذخیره نمی‌شود. کالاهای خدماتی و نرم‌افزاری وارد LOM سخت‌افزار نمی‌شوند.</p>
      <Button disabled={busy} onClick={() => void preview("project")}>پیش‌نمایش فایل‌های اولیه پروژه</Button>
      <details className="rounded-xl border border-border p-4"><summary className="cursor-pointer text-sm">انتخاب نسخه اصلاح‌شده فایل‌ها</summary><div className="my-4 grid gap-4 md:grid-cols-2"><Field label="فایل محصولات (product_part_number)"><input type="file" accept=".xlsx" onChange={e => setProductsFile(e.target.files?.[0] ?? null)}/></Field><Field label="فایل قطعات مدل‌ها (per_product_components)"><input type="file" accept=".xlsx" onChange={e => setComponentsFile(e.target.files?.[0] ?? null)}/></Field></div><Button variant="outline" disabled={busy || !productsFile || !componentsFile} onClick={() => void preview("upload")}>پیش‌نمایش فایل‌های انتخاب‌شده</Button></details>
    </div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-danger">{error}</p>}
    {result && <div role="status" className="panel space-y-3 border-teal-200 bg-teal-50 p-5"><h3 className="flex items-center gap-2 font-bold text-success"><CheckCircle2/>{result.alreadyImported ? "این پیش‌نمایش قبلاً ثبت شده است" : "ورود کاتالوگ تکمیل شد"}</h3><p className="text-sm leading-8">{persianDigits(result.summary.productsCreated)} محصول، {persianDigits(result.summary.partsCreated)} قطعه و {persianDigits(result.summary.bomsCreated)} نسخه LOM ایجاد شد. {persianDigits(result.summary.bomsUnchanged)} LOM بدون تغییر حفظ شد.</p>{result.summary.withoutBom.length > 0 && <p className="text-sm leading-8">مدل‌های بدون LOM: <span dir="ltr">{result.summary.withoutBom.join("، ")}</span></p>}</div>}
    {report && <>
      <div className="panel p-5"><h3 className="font-bold">گزارش بررسی</h3><p className="mt-3 text-sm">{persianDigits(report.plan.products.filter(p => !p.skip).length)} محصول · {persianDigits(report.plan.rows.filter(r => !r.skip).length)} ردیف قطعه · {persianDigits(errors.length)} خطا · {persianDigits(warnings.length)} هشدار</p><p className="mt-2 text-xs leading-7 text-muted-foreground">مدل‌های بدون شیت، بدون LOM ثبت می‌شوند. تعدادهای مبهم و پارت‌نامبرهای مفقود باید اصلاح شوند؛ اگر ردیفی را کنار می‌گذارید، LOM آن مدل ناقص خواهد بود.</p>
        {!validated && <p role="status" className="mt-3 text-sm text-warning">پیش‌نمایش تغییر کرده است؛ «بررسی دوباره» را بزنید.</p>}
        <div className="mt-4 max-h-60 space-y-2 overflow-y-auto">{report.issues.map((issue, index) => <p key={index} className={`rounded-lg p-3 text-xs leading-7 ${issue.severity === "error" ? "bg-red-50 text-danger" : "bg-amber-50 text-warning"}`}><b dir="ltr">{issue.source}</b> — {issue.message}</p>)}</div>
        <details className="mt-4 text-sm"><summary className="cursor-pointer">ردیف‌های خارج از دامنه ({persianDigits(report.plan.excluded.length)})</summary><ul className="mt-3 space-y-2 text-xs leading-7 text-muted-foreground">{report.plan.excluded.map((item, index) => <li key={index}>{item}</li>)}</ul></details>
      </div>
      <details className="panel p-5"><summary className="cursor-pointer font-bold">بررسی محصولات و انتخاب ردیف‌ها</summary><div className="mt-4 overflow-x-auto"><table className="w-full text-right text-sm"><thead><tr>{["ورود", "پارت‌نامبر", "نام انگلیسی", "خانواده", "نوع"].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{report.plan.products.map((product, index) => <tr key={index} className="border-t border-border"><td className="p-2"><input type="checkbox" aria-label={`ورود محصول ${product.partNumber}`} checked={!product.skip} onChange={e => { setReport(r => r && ({ ...r, plan: { ...r.plan, products: r.plan.products.map((p, i) => i === index ? { ...p, skip: !e.target.checked } : p) } })); setValidated(false); }}/></td><td className="p-2" dir="ltr">{product.partNumber}</td><td className="min-w-72 p-2"><Input aria-label={`نام محصول ${product.partNumber}`} dir="ltr" value={product.name} onChange={e => { setReport(r => r && ({ ...r, plan: { ...r.plan, products: r.plan.products.map((p, i) => i === index ? { ...p, name: e.target.value } : p) } })); setValidated(false); }}/></td><td className="p-2" dir="ltr">{product.family}</td><td className="p-2">{product.unitType}</td></tr>)}</tbody></table></div></details>
      <div className="panel space-y-4 p-5"><h3 className="font-bold">اصلاح ردیف‌های قطعات و LOM</h3><Field label="فیلتر ردیف‌های ورود"><Input value={query} onChange={e => setQuery(e.target.value)} placeholder="نام شیت، قطعه یا پارت‌نامبر"/></Field><div className="max-h-[36rem] overflow-auto"><table className="w-full text-right text-xs"><thead className="sticky top-0 z-10 bg-card"><tr>{["ورود / منبع", "دسته", "نام قطعه", "پارت‌نامبر", "تعداد", "متغیر", "اختیاری", "نام جایگزین", "پارت‌نامبر جایگزین"].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{report.plan.rows.map((row, index) => ({ row, index })).filter(({ row }) => JSON.stringify(row).toLowerCase().includes(query.toLowerCase())).map(({ row, index }) => <tr key={index} className={`border-t border-border ${row.skip ? "opacity-50" : ""}`}>
        <td className="p-2"><label className="flex items-center gap-2"><input type="checkbox" aria-label={`ورود ردیف ${row.source}`} checked={!row.skip} onChange={e => patchRow(index, { skip: !e.target.checked })}/><span dir="ltr" className="whitespace-nowrap">{row.source}</span></label></td>
        {(["category", "name", "partNumber"] as const).map(key => <td key={key} className="min-w-44 p-2"><Input aria-label={`${fieldNames[key]} ${row.source}`} dir="ltr" value={row[key]} onChange={e => patchRow(index, { [key]: e.target.value })}/></td>)}
        <td className="min-w-24 p-2"><Input aria-label={`تعداد ${row.source}`} aria-invalid={row.quantity < 0} type="number" min={0} max={10000} value={row.quantity} onChange={e => patchRow(index, { quantity: Number(e.target.value) })}/></td>
        {(["variable", "optional"] as const).map(key => <td key={key} className="p-2"><input type="checkbox" aria-label={`${fieldNames[key]} ${row.source}`} checked={row[key]} onChange={e => patchRow(index, { [key]: e.target.checked })}/></td>)}
        {(["alternativeName", "alternativePartNumber"] as const).map(key => <td key={key} className="min-w-44 p-2"><Input aria-label={`${fieldNames[key]} ${row.source}`} dir="ltr" value={row[key]} onChange={e => patchRow(index, { [key]: e.target.value })}/></td>)}
      </tr>)}</tbody></table></div></div>
      <div className="panel flex flex-wrap items-center gap-3 p-5"><Button variant="outline" disabled={busy} onClick={async () => { setBusy(true); setError(""); try { setReport(await requestJson("/api/catalog/import/validate", "POST", report.plan)); setValidated(true); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>بررسی دوباره</Button><Button disabled={busy || !validated || errors.length > 0 || !!result} onClick={async () => { setBusy(true); setError(""); try { setResult(await requestJson("/api/catalog/import/commit", "POST", report.plan)); await reload(); } catch (e) { setError((e as Error).message); setValidated(false); } finally { setBusy(false); } }}>ثبت نهایی کاتالوگ</Button><p className="flex items-center gap-2 text-xs leading-7 text-muted-foreground"><AlertTriangle size={16}/>{busy ? "در حال پردازش…" : "ثبت در یک تراکنش انجام می‌شود؛ ورود مجدد همان پیش‌نمایش رکورد تکراری نمی‌سازد."}</p></div>
    </>}
  </div>;
}
