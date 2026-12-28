"use client";
import { FileUpload } from "@/components/file-upload";
import { useState } from "react";
import { FileSpreadsheet, CheckCircle2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { persianDigits } from "@/lib/date";
import { requestJson } from "@/modules/auth/client";
import { Field } from "./catalog-workspace";
import type { ImportPlan, ImportRow, ImportIssue } from "./import-schema";
import type { DetailPreview } from "./detail-import";
type Report = { plan: ImportPlan; issues: ImportIssue[]; hash: string };
const fieldNames = { category: "دسته", name: "نام قطعه", partNumber: "پارت‌نامبر", variable: "متغیر", optional: "اختیاری", alternativeName: "نام جایگزین", alternativePartNumber: "پارت‌نامبر جایگزین" };
async function fileBase64(file: File) {
  if (file.size > 1024 * 1024) throw new Error("حجم هر فایل باید کمتر از یک مگابایت باشد.");
  return new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(",")[1]); reader.onerror = () => reject(new Error("فایل خوانده نشد.")); reader.readAsDataURL(file); });
}
export function CatalogImportPanel({ reload,versions,canImportV2=true }: { versions:number[]; canImportV2?:boolean; reload: () => Promise<void> }) {
  const [report, setReport] = useState<Report | null>(null), [validated, setValidated] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [productsFile, setProductsFile] = useState<File | null>(null), [componentsFile, setComponentsFile] = useState<File | null>(null), [query, setQuery] = useState("");
  const [result, setResult] = useState<{ alreadyImported: boolean; summary: { productsCreated: number; partsCreated: number; bomsCreated: number; bomsUnchanged: number; withoutBom: string[] } } | null>(null);
  const patchRow = (index: number, patch: Partial<ImportRow>) => { setReport(current => current && ({ ...current, plan: { ...current.plan, rows: current.plan.rows.map((row, i) => i === index ? { ...row, ...patch } : row) } })); setValidated(false); };
  const [details,setDetails]=useState<(DetailPreview & {version?:number;nextVersion?:number})|null>(null);
  const [chosen,setChosen]=useState<string[]>([]);
  const [mode,setMode]=useState<"update"|"new">("update");
  const [published,setPublished]=useState(2);
  const [updated,setUpdated]=useState(0);
  const [salesFile,setSalesFile]=useState<File|null>(null);
  async function preview(source: "project" | "upload" | "sales") {
    setBusy(true); setError(""); setResult(null);
    try {
      setReport(null);setValidated(false);setDetails(null);setUpdated(0);
      if(source==="sales"&&salesFile){
        const response=await requestJson("/api/catalog/import/sales","POST",{file:await fileBase64(salesFile)});
        if(response.kind==="details"){
          setMode("update");setDetails(response);
          setChosen(response.changes.map((c:DetailPreview["changes"][number])=>c.pn));
          return;
        }
        setReport(response);
        setMode("update");
        setValidated(true);return;
      }
      if (source === "upload" && (!productsFile || !componentsFile)) throw new Error("هر دو فایل اکسل را انتخاب کنید.");
      const body = source === "project" ? { source } : { source, productsFile: await fileBase64(productsFile!), componentsFile: await fileBase64(componentsFile!) };
      setReport(await requestJson("/api/catalog/import/preview", "POST", body)); setValidated(true);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const step = result || updated ? 2 : report || details ? 1 : 0;
  const errors = report?.issues.filter(i => i.severity === "error") ?? [];
  const warnings = report?.issues.filter(i => i.severity === "warning") ?? [];
  return <div className="space-y-5">
    <div className="panel space-y-5 p-5"><div className="flex items-center gap-3"><FileSpreadsheet className="text-primary"/><div><h2 className="text-lg font-bold">ورود محصولات و LOM از Excel</h2></div></div>
      <ol aria-label="مراحل ورود کاتالوگ" className="grid gap-2 text-xs sm:grid-cols-3">{["انتخاب فایل‌ها", "بررسی و اصلاح", "ثبت نهایی"].map((label, index) => <li key={label} aria-current={index === step ? "step" : undefined} className={index === step ? "rounded-lg bg-primary/10 p-2 font-semibold text-primary" : "rounded-lg border border-border p-2 text-muted-foreground"}>{persianDigits(index + 1)}. {label}</li>)}</ol>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3 text-sm"><strong>دریافت فایل استاندارد</strong>
          {versions.map(n=><a key={n} className="rounded-lg bg-primary/10 px-3 py-2 text-primary hover:bg-primary/15" href={"/api/catalog/import/standard/"+n} download>اکسل نسخه {persianDigits(n)}</a>)}
        </div>
        <p className="text-xs leading-6 text-muted-foreground">در برگه LOM آیتم، مدل، پارت‌نامبر قطعه و تعداد را ویرایش کنید. عنوان نسخه و مشخصات محصول را حفظ کنید و سریال را خالی بگذارید.</p>
        <details><summary className="cursor-pointer text-xs text-muted-foreground">قالب‌های قبلی</summary>
        {canImportV2 && <><a className="text-sm font-medium text-primary underline" href="/api/catalog/import/template" download>دریافت الگوی اکسل نسخه ۲</a>
        <p className="text-sm leading-7">در فایل دارای شیت اختصاصی، قطعات را در برگه هر پارت‌نامبر ویرایش کنید. فقط برگه‌های تغییرکرده برای ثبت نسخه ۲ پیشنهاد می‌شوند.</p></>}
        <p className="text-sm leading-7">در قالب ساده، برگه‌های Products و LOM خوانده می‌شوند.</p></details>
        <FileUpload disabled={busy} label="فایل یکپارچه محصولات و قطعات" accept=".xlsx" multiple={false} files={salesFile?[salesFile]:[]} onChange={([file])=>{setSalesFile(file??null);setDetails(null);setUpdated(0);setReport(null);setResult(null);setValidated(false)}}/>
        <Button disabled={busy||!salesFile} onClick={()=>void preview("sales")}>بررسی فایل</Button>
      </div>
      <details><summary className="cursor-pointer text-sm text-muted-foreground">ورود با قالب قدیمی دو فایلی</summary>
      <p className="text-sm leading-8 text-muted-foreground">دو فایل اولیه پروژه آماده‌اند. ابتدا پیش‌نمایش را ببینید؛ تا انتخاب «ثبت نهایی» داده‌ای ذخیره نمی‌شود. کالاهای خدماتی و نرم‌افزاری وارد LOM سخت‌افزار نمی‌شوند.</p>
      <Button disabled={busy} onClick={() => void preview("project")}>پیش‌نمایش فایل‌های اولیه پروژه</Button>
      <details className="rounded-xl border border-border p-4"><summary className="cursor-pointer text-sm">انتخاب نسخه اصلاح‌شده فایل‌ها</summary><div className="my-4 grid gap-4 md:grid-cols-2"><FileUpload label="فایل محصولات (product_part_number)" accept=".xlsx" multiple={false} files={productsFile ? [productsFile] : []} onChange={([file]) => setProductsFile(file ?? null)}/><FileUpload label="فایل قطعات مدل‌ها (per_product_components)" accept=".xlsx" multiple={false} files={componentsFile ? [componentsFile] : []} onChange={([file]) => setComponentsFile(file ?? null)}/></div><Button variant="outline" disabled={busy || !productsFile || !componentsFile} onClick={() => void preview("upload")}>پیش‌نمایش فایل‌های انتخاب‌شده</Button></details>
      </details>
    </div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-danger">{error}</p>}
    {updated>0 && <p role="status" className="panel p-4 text-success">نسخه {persianDigits(published)} برای {persianDigits(updated)} محصول ثبت شد.</p>}
    {details && <section className="panel space-y-4 p-5 text-sm">
      <h3 className="font-bold">بررسی تغییرات · نسخه {persianDigits(details.version??2)}</h3>
      <p role="status">{persianDigits(details.checked)} محصول بررسی شد. {details.changes.length?persianDigits(details.changes.length)+" محصول با کاتالوگ تفاوت دارد.":"تغییری برای ثبت وجود ندارد."}</p>
      {!!details.changes.length && <>
        {details.version && <fieldset disabled={busy} className="flex flex-wrap gap-4 rounded-xl bg-muted p-3">
          <label><input type="radio" name="publication" checked={mode==="update"} onChange={()=>setMode("update")}/> به‌روزرسانی نسخه {persianDigits(details.version)}</label>
          <label><input type="radio" name="publication" checked={mode==="new"} onChange={()=>setMode("new")}/> انتشار نسخه جدید {persianDigits(details.nextVersion!)}</label>
        </fieldset>}
        <p className="text-xs leading-6 text-muted-foreground">فقط محصولات انتخاب‌شده ثبت می‌شوند. ردیف‌های حذف‌شده از فهرست این محصولات کنار گذاشته می‌شوند. دستگاه‌های قبلی تغییری نمی‌کنند.</p>
        <div className="max-h-96 overflow-auto"><table className="w-full text-right text-sm">
          <thead><tr>{["انتخاب محصول","آیتم‌های متفاوت","ردیف فعلی","ردیف جدید"].map(t=><th key={t} className="p-3">{t}</th>)}</tr></thead>
          <tbody>{details.changes.map(c=><tr key={c.pn} className="border-b border-border">
            <td className="p-3"><label className="flex cursor-pointer items-center gap-2"><input disabled={busy} type="checkbox" className="accent-primary" checked={chosen.includes(c.pn)} onChange={()=>setChosen(list=>list.includes(c.pn)?list.filter(x=>x!==c.pn):[...list,c.pn])}/><bdi>{c.pn}</bdi></label></td>
            <td className="p-3"><details><summary className="cursor-pointer text-primary"><bdi>{c.items.map(r=>r.item).join("، ")}</bdi></summary>
              {c.items.map(r=><div key={r.item} className="mt-2 space-y-1 rounded-lg bg-muted p-3 text-xs leading-6">
                <strong>{r.item}</strong><p>فعلی · <bdi>{r.previous}</bdi></p><p>جدید · <bdi>{r.next}</bdi></p>
              </div>)}</details></td><td className="p-3">{persianDigits(c.before)}</td><td className="p-3">{persianDigits(c.after)}</td>
          </tr>)}</tbody>
        </table></div>
        <Button disabled={busy||!chosen.length} onClick={async()=>{
          if(!salesFile)return;
          setBusy(true);setError("");
          try{
            await requestJson("/api/catalog/import/sales","POST",{file:await fileBase64(salesFile),confirmation:{mode,token:details.token,selected:chosen}});
            setPublished(mode==="new"?details.nextVersion!:details.version??2);setUpdated(chosen.length);setDetails(null);await reload();
          }catch(e){setError((e as Error).message);}finally{setBusy(false);}
        }}>{mode==="new"?"انتشار نسخه جدید برای":"ثبت تغییرات"} {persianDigits(chosen.length)} محصول</Button>
      </>}
    </section>}
    {result && <div role="status" className="panel space-y-3 border-teal-200 bg-teal-50 p-5"><h3 className="flex items-center gap-2 font-bold text-success"><CheckCircle2/>{result.alreadyImported ? "این پیش‌نمایش قبلاً ثبت شده است" : "ورود کاتالوگ تکمیل شد"}</h3><p className="text-sm leading-8">{persianDigits(result.summary.productsCreated)} محصول، {persianDigits(result.summary.partsCreated)} قطعه و {persianDigits(result.summary.bomsCreated)} نسخه LOM ایجاد شد. {persianDigits(result.summary.bomsUnchanged)} LOM بدون تغییر حفظ شد.</p>{result.summary.withoutBom.length > 0 && <p className="text-sm leading-8">مدل‌های بدون LOM: <span dir="ltr">{result.summary.withoutBom.join("، ")}</span></p>}</div>}
    {report && <>
      <div className="panel p-5"><h3 className="font-bold">گزارش بررسی</h3>{report.plan.edition===2&&<p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm leading-7 text-amber-950">با ثبت نهایی، فهرست کامل نسخه ۲ محصولات دارای ردیف جایگزین می‌شود. دستگاه‌های قبلی و محصولات بدون ردیف تغییر نمی‌کنند.</p>}<p className="mt-3 text-sm">{persianDigits(report.plan.products.filter(p => !p.skip).length)} محصول · {persianDigits(report.plan.rows.filter(r => !r.skip).length)} ردیف قطعه · {persianDigits(errors.length)} خطا · {persianDigits(warnings.length)} هشدار</p><p className="mt-2 text-xs leading-7 text-muted-foreground">مدل‌های بدون شیت، بدون LOM ثبت می‌شوند. تعدادهای مبهم و پارت‌نامبرهای مفقود باید اصلاح شوند؛ اگر ردیفی را کنار می‌گذارید، LOM آن مدل ناقص خواهد بود.</p>
        {!validated && <p role="status" className="mt-3 text-sm text-warning">پیش‌نمایش تغییر کرده است؛ «بررسی دوباره» را بزنید.</p>}
        <div className="mt-4 max-h-60 space-y-2 overflow-y-auto">{report.issues.map((issue, index) => <p key={index} className={`rounded-lg p-3 text-xs leading-7 ${issue.severity === "error" ? "bg-red-50 text-danger" : "bg-amber-50 text-warning"}`}><bdi dir="ltr">{issue.source}</bdi>{issue.columns && <> · ستون <bdi dir="ltr">{issue.columns}</bdi></>}<span className="block">{issue.message}</span></p>)}</div>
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
