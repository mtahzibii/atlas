"use client";
import { SearchMultiSelect } from "@/components/search-select";
import { askDecision } from "@/components/decision-dialog";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronDown, ArrowUp, ArrowDown, Plus, Trash2 } from "lucide-react";
import { LoadingState } from "@/components/ui/loading-state";
import { Toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select } from "@/modules/tested-parts/controls";
import { requestJson } from "@/modules/auth/client";
import { families } from "@/modules/catalog/schemas";
import { checklistDefaults } from "@/modules/checklists/policy";
import { definitionsSchema, requiresApproval, type StepDefinition } from "./policy";
import { persianDigits } from "@/lib/date";
import type { TemplateOptions } from "./types";

type Mode = "current" | "base" | "custom";
const modes = { current: "نسخهٔ فعلی", base: "استفاده از قالب پایه", custom: "شروع از ابتدا" };

function withPrincipal(step:StepDefinition):StepDefinition {
  return {...step,executorRoles:[...new Set(["ADMIN",...step.executorRoles])],approverRoles:[...new Set(["ADMIN",...step.approverRoles])]};
}
function toggle(values: string[], value: string, checked: boolean) {
  return checked ? [...values, value] : values.filter(item => item !== value);
}

function Tick({ label, checked, onChange, disabled }: {
  label: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void;
}) {
  return <label className="flex min-h-10 items-center gap-2 text-sm">
    <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={checked} disabled={disabled}
      onChange={event => onChange(event.target.checked)}/>{label}
  </label>;
}

export function TemplateEditor() {
  const [data, setData] = useState<TemplateOptions | null>(null);
  const [scope, setScope] = useState("DEFAULT");
  const [mode, setMode] = useState<Mode>("base");
  const [rows, setRows] = useState<StepDefinition[]>([]);
  const [baseline, setBaseline] = useState<StepDefinition[]>([]);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState("");
  const [needsDependencies, setNeedsDependencies] = useState<string[]>([]);
  const generation = useRef(0);

  const load = useCallback(async () => {
    const id = ++generation.current;
    setError("");
    try {
      const result = await requestJson("/api/workflow/templates");
      if (id === generation.current) setData(result);
    } catch (cause) {
      if (id === generation.current) setError((cause as Error).message);
    }
  }, []);
  useEffect(() => { void load(); return () => { generation.current++; }; }, [load]);

  const product = data?.products.find(item => scope === "MODEL:" + item.id);
  const parentScope = product ? "FAMILY:" + product.family : "DEFAULT";
  const current = data?.templates.find(item => item.scopeKey === scope);
  const inherited = data?.templates.find(item => item.scopeKey === parentScope)
    ?? data?.templates.find(item => item.scopeKey === "DEFAULT");
  const base = scope === "DEFAULT" ? current : inherited;
  const checklistOptions = new Map<string, TemplateOptions["checklistTemplates"][number]>();
  for (const key of new Set([scope, parentScope, "DEFAULT"])) {
    for (const item of data?.checklistTemplates ?? []) {
      if ((item.scopeKey ?? "DEFAULT") === key && !checklistOptions.has(item.code)) checklistOptions.set(item.code, item);
    }
  }

  useEffect(() => {
    if (!data) return;
    const initial = definitionsSchema.parse(current?.steps ?? base?.steps ?? data.defaults).map(withPrincipal);
    setRows(initial);
    setBaseline(initial);
    setMode(current && scope !== "DEFAULT" ? "current" : "base");
    setReason("");
    setOpen("");
    setNeedsDependencies([]);
  }, [scope, data, current, base]);

  const removed = baseline.filter(step => !rows.some(row => row.key === step.key));
  const changed = rows.filter((row, i) => JSON.stringify(row) !== JSON.stringify(baseline[i]));
  const discard = async () => !(changed.length || removed.length || reason.trim()) || await askDecision("تغییرات ذخیره‌نشده کنار گذاشته شود؟");

  async function selectMode(next: Mode) {
    if (!data || mode === next || !(await discard())) return;
    const source = definitionsSchema.parse(base?.steps ?? data.defaults).map(withPrincipal);
    setRows(next === "custom" ? [] : next === "current" ? baseline : source);
    setReason("");
    setError("");
    setNotice("");
    setOpen("");
    setNeedsDependencies([]);
    setMode(next);
  }

  function patch(index: number, values: Partial<StepDefinition>) {
    const next = rows.map((row, i) => i === index ? { ...row, ...values } : row);
    setRows(next);
    setError("");
  }

  function add() {
    const key = "CUSTOM_" + Date.now().toString(36).toUpperCase();
    setError("");
    const step: StepDefinition = {
      key, title: "", required: true, fileEnabled: false, fileRequired: false, notesEnabled: false,
      notesRequired: false, checklistCode: null, executorRoles: ["ADMIN"], approverRoles: ["ADMIN"], dependencies: [],
    };
    setRows([...rows, step]);
    setOpen(key);
    setNotice("");
    requestAnimationFrame(() => document.getElementById("title-" + key)?.focus());
  }

  async function remove(step: StepDefinition) {
    if (!await askDecision("مرحله «" + (step.title || "جدید") + "» از این نسخه و پیش‌نیازهای مراحل بعد حذف شود؟")) return;
    setRows(rows.filter(row => row.key !== step.key).map(row => ({
      ...row, dependencies: row.dependencies.filter(key => key !== step.key),
    })));
    setNeedsDependencies(previous => previous.filter(key => key !== step.key && !rows.find(row=>row.key===key)?.dependencies.includes(step.key)));
    setOpen("");
    setError("");
  }

  function move(index: number, offset: number) {
    const next = [...rows];
    const [item] = next.splice(index, 1);
    next.splice(index + offset, 0, item);
    setRows(next);
    setError("");
  }

  async function publish(event: FormEvent) {
    event.preventDefault();
    if (!data || busy) return;
    setNotice("");
    setError("");
    for (const [i, row] of rows.entries()) {
      const issue = row.title.trim().length < 2 ? "عنوان مرحله را وارد کنید."
        : row.fileEnabled && !row.fileTitle?.trim() ? "عنوان فایل را وارد کنید."
        : row.checklistCode === "" ? "نوع چک‌لیست را انتخاب کنید."
        : !row.executorRoles.length ? "نقش مجاز اجرا را انتخاب کنید." : requiresApproval(row,i) && !row.approverRoles.length ? "نقش مجاز تأیید را انتخاب کنید."
        : needsDependencies.includes(row.key) && !row.dependencies.length ? "پیش‌نیاز را انتخاب کنید یا گزینهٔ پیش‌نیاز را بردارید." : "";
      if (issue) {
        setError("مرحله " + persianDigits(i + 1) + "، " + issue);
        setOpen(row.key);
        requestAnimationFrame(() => document.getElementById("stage-editor-" + row.key)?.scrollIntoView({block:"center"}));
        return;
      }
    }
    const result = definitionsSchema.safeParse(rows.map((row,i)=>({...row,approvalRequired:requiresApproval(row,i),approverIds:requiresApproval(row,i)?row.approverIds:[],approverRoles:requiresApproval(row,i)?row.approverRoles:[]})));
    if (!result.success) { setError(result.error.issues[0].message); return; }
    setBusy(true);
    try {
      const saved = await requestJson("/api/workflow/templates", "POST", {
        scopeKey: scope, expectedLatestVersion: current?.version ?? 0, steps: result.data, reason,
      });
      setData({ ...data, templates: [{ ...current, ...saved, scopeKey: scope, steps: result.data,
        version: saved.version ?? (current?.version ?? 0) + 1 }, ...data.templates] });
      setNotice("نسخه جدید قالب منتشر شد. این نسخه برای گردش‌های جدید اعمال می‌شود.");
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  if (!data) return error ? <div role="alert" className="panel p-5">{error} <Button onClick={load}>تلاش دوباره</Button></div> : <LoadingState message="دریافت تنظیمات…"/>;
  return <section className="min-w-0 space-y-5">
    <h1 className="text-2xl font-bold">تنظیمات مراحل تولید</h1>
    {notice && <Toast message={notice}/>}
    <form onSubmit={publish}>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <div className="panel space-y-4 p-5">
          <Select label="دامنه قالب مراحل" value={scope} onChange={async next => {
            if (await discard()) { setScope(next); setError(""); setNotice(""); }
          }}>
            <option value="DEFAULT">قالب پیش‌فرض همه محصولات</option>
            <optgroup label="خانوادهٔ محصول">{families.map(f => <option key={f} value={"FAMILY:" + f}>{f}</option>)}</optgroup>
            <optgroup label="محصول">{data.products.map(p => <option key={p.id} value={"MODEL:" + p.id}>{p.partNumber}</option>)}</optgroup>
          </Select>
          <div className="grid gap-3 md:grid-flow-col md:auto-cols-fr">
            {(["current","base","custom"] as const).map(choice => {
              if (choice === "current" && (!current || scope === "DEFAULT")) return null;
              return <label key={choice} className={"flex cursor-pointer items-start gap-3 rounded-xl border p-4 " + (mode === choice ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40")}>
                <input type="radio" name="mode" className="mt-1 accent-primary" checked={mode === choice} onChange={() => selectMode(choice)}/>
                <span className="text-sm font-semibold">{modes[choice]}
                  <span className="mt-1 block text-xs font-normal leading-6 text-muted-foreground">
                    {choice === "custom" ? "با فهرست خالی شروع کنید و مراحل را به ترتیب دلخواه بسازید."
                      : choice === "current" ? "ویرایش نسخهٔ " + persianDigits(current!.version) + " این دامنه"
                      : base?.scopeKey.startsWith("FAMILY:") ? "مراحل خانوادهٔ " + product?.family : "مراحل پیش‌فرض تولید"}
                  </span>
                </span>
              </label>;
            })}
          </div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-bold">مراحل تولید ({persianDigits(rows.length)})</h2>
          <Button type="button" disabled={rows.length >= 30} onClick={add}><Plus size={16}/>افزودن مرحله</Button>
        </div>
        {!rows.length && <div className="rounded-xl border border-dashed border-border p-8 text-center"><h3 className="font-semibold">هنوز مرحله‌ای تعریف نشده است</h3><p className="mt-2 text-sm text-muted-foreground">برای شروع، «افزودن مرحله» را بزنید و عنوان و نقش‌های مجاز را مشخص کنید.</p></div>}
        {rows.map((row, i) => {
          const order = row.key === "ORDER", parts = row.key === "PARTS";
          const defaultUpload = order || row.key === "ATP";
          const code = row.checklistCode === undefined ? checklistDefaults[row.key] : row.checklistCode;
          const checklist = code !== null && code !== undefined;
          const upload = row.fileEnabled ?? (defaultUpload || (!parts && !checklist));
          const notes = row.notesEnabled ?? !parts;
          const dependencies = row.dependencies.length > 0 || needsDependencies.includes(row.key);
          const title = row.title.trim() || "مرحله جدید";
          const update = (values: Partial<StepDefinition>) => patch(i, values);
          return <details key={scope + row.key} id={"stage-editor-" + row.key} name="template-stage"
            className="panel group/stage min-w-0" open={open === row.key}>
            <summary onClick={event => {event.preventDefault(); setOpen(open === row.key ? "" : row.key);}}
              className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-muted/40 [&::-webkit-details-marker]:hidden">
              <span className="rounded-md bg-primary/10 px-2 py-1 text-xs text-primary">{persianDigits(i+1)}</span>
              <span className="min-w-0 flex-1 break-words text-sm font-semibold">{title}
                <span className="mt-1 block text-xs font-normal text-muted-foreground">
                  {[row.required ? "الزامی" : "اختیاری", requiresApproval(row,i)?"با تأیید":"بدون تأیید", upload && "فایل", checklist && (checklistOptions.get(code)?.title || "چک‌لیست"), dependencies && persianDigits(row.dependencies.length) + " پیش‌نیاز"].filter(Boolean).join(" · ")}
                </span>
              </span>
              <ChevronDown size={16} className="shrink-0 group-open/stage:rotate-180"/>
            </summary>
            <div className="space-y-4 border-t border-border p-4 sm:p-5">
              <Field label={"عنوان مرحله " + (i+1)}>
                <Input id={"title-" + row.key} maxLength={200} value={row.title} onChange={event => update({title:event.target.value})}/>
              </Field>
              {<div className="grid gap-4 rounded-xl bg-muted/40 p-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Tick label="بارگذاری فایل" checked={upload} onChange={enabled => update({
                    fileEnabled:enabled, fileTitle:enabled ? row.fileTitle || "" : undefined, fileRequired:false,
                  })}/>
                  {upload && <Field label="عنوان فایل"><Input maxLength={200} placeholder="مثلاً گزارش آزمون" value={row.fileTitle ?? (order ? "فرم سفارش تولید" : "فایل مرحله " + row.title)}
                    onChange={event => update({fileEnabled:true,fileTitle:event.target.value})}/></Field>}
                  {upload && !order && <Tick label="بارگذاری فایل الزامی است" checked={row.fileRequired}
                    onChange={fileRequired => update({fileRequired,fileEnabled:true,fileTitle:row.fileTitle || ("فایل مرحله " + row.title).slice(0,200)})}/>}
                  <Tick label="ثبت توضیحات" checked={notes} onChange={enabled => update({notesEnabled:enabled, notesRequired:false})}/>
                </div>
                {<div className="space-y-2">
                  <Tick label="چک‌لیست دارد" checked={checklist} onChange={enabled => update({
                    checklistCode:enabled ? "" : null,
                    ...(row.fileEnabled === undefined ? {fileEnabled:upload,fileRequired:upload && row.fileRequired,fileTitle:upload ? ("فایل مرحله " + row.title).slice(0,200) : undefined} : {}),
                  })}/>
                  {checklist && <Select label={"چک‌لیست مرحله " + (i+1)} value={code} onChange={value => update({checklistCode:value})}>
                    <option value="">انتخاب نوع چک‌لیست</option>
                    {Array.from(checklistOptions.values(), item => <option key={item.code} value={item.code}>{item.title}{item.isSample ? " (نمونه)" : ""}</option>)}
                  </Select>}
                  {checklist && !checklistOptions.size && <p className="text-xs text-danger">برای این دامنه چک‌لیستی منتشر نشده است.</p>}
                </div>}
              </div>}
              {parts && <p className="text-sm text-muted-foreground">ثبت سریال از بخش قطعات انجام می‌شود. در صورت افزودن فایل، توضیحات یا چک‌لیست، تکمیل مرحله از پروندهٔ دستگاه انجام می‌شود.</p>}
              <Tick label="نیاز به تأیید مرحله" checked={requiresApproval(row,i)} onChange={approvalRequired=>update({approvalRequired})}/>
              <div className={requiresApproval(row,i)?"grid gap-4 md:grid-cols-2":"grid gap-4"}>
                {(["executorRoles","approverRoles"] as const).filter(field=>field==="executorRoles" || requiresApproval(row,i)).map(field => <fieldset key={field} className="min-w-0 rounded-xl border border-border px-4 pb-3">
                  <legend className="px-2 text-sm font-semibold">{field === "executorRoles" ? "نقش‌های مجاز اجرا" : "نقش‌های مجاز تأیید"}</legend>
                  <div className="grid gap-x-3 lg:grid-cols-2">{data.roles.map(role =>
                    <Tick key={role.code} label={role.code==="ADMIN"?"مدیر اصلی (همیشه مجاز)":role.name} disabled={role.code==="ADMIN"} checked={role.code==="ADMIN"||row[field].includes(role.code)}
                      onChange={checked => update({[field]:toggle(row[field],role.code,checked)})}/>)}</div>
                </fieldset>)}
                {requiresApproval(row,i) && <div className="col-span-full space-y-1">
                  <SearchMultiSelect label="محدود کردن تأیید به افراد مشخص (اختیاری)"
                    values={row.approverIds??[]} onChange={approverIds=>update({approverIds})}
                    options={(data.reviewers??[]).filter(user=>!user.roles.includes("ADMIN") && user.roles.some(role=>row.approverRoles.includes(role)))
                      .map(user=>({value:user.id,label:user.name}))}/>
                  <p className="text-xs leading-6 text-muted-foreground">اگر فردی انتخاب نکنید، همهٔ کاربران دارای مجوز در نقش‌های تأییدکننده می‌توانند درخواست را بررسی کنند. مدیر اصلی همیشه مجاز است.</p>
                </div>}
              </div>
              <div className="flex flex-wrap gap-x-6 border-y border-border py-2">
                <Tick label="مرحله الزامی" checked={row.required} onChange={required => update({required})}/>
                <Tick label="توضیح الزامی" disabled={!notes} checked={notes && row.notesRequired} onChange={notesRequired => update({notesRequired})}/>
              </div>
              {i > 0 && <div>
                <Tick label="پیش‌نیاز دارد" checked={dependencies} onChange={checked => {
                  setNeedsDependencies(toggle(needsDependencies,row.key,checked));
                  if (!checked) update({dependencies:[]});
                }}/>
                {dependencies && <div className="grid gap-x-4 rounded-lg bg-muted/40 px-4 py-2 md:grid-cols-2">
                  {rows.slice(0,i).map(other => <Tick key={other.key} label={other.title || "مرحله جدید"}
                    checked={row.dependencies.includes(other.key)}
                    onChange={checked => update({dependencies:toggle(row.dependencies, other.key, checked)})}/>)}
                </div>}
              </div>}
              {<div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={i === 0 || row.dependencies.includes(rows[i-1].key)} onClick={() => move(i,-1)}><ArrowUp size={15}/>بالاتر</Button>
                <Button type="button" variant="outline" disabled={i >= rows.length-1 || rows[i+1].dependencies.includes(row.key)} onClick={() => move(i,1)}><ArrowDown size={15}/>پایین‌تر</Button>
                <Button type="button" variant="ghost" className="ms-auto text-danger" onClick={() => remove(row)}><Trash2 size={16}/>حذف مرحله</Button>
              </div>}
              {error && open === row.key && <p className="text-sm text-danger">{error}</p>}
            </div>
          </details>;
        })}
        <section className="panel space-y-3 p-5">
          <h2 className="font-bold">بازبینی و انتشار</h2>
          <p className="text-sm leading-7 text-muted-foreground">نسخهٔ {persianDigits((current?.version ?? 0)+1)} برای گردش‌های جدید منتشر می‌شود. پس از تکمیل مراحل الزامی و تعیین تکلیف کارهای باز، قطعات الزامی LOM برای ورود به انبار بررسی می‌شوند. اگر همهٔ مراحل اختیاری باشند، هر مرحله باید تکمیل یا توسط مدیر رد شود.</p>
          {changed.length > 0 && <p className="text-sm">مراحل جدید یا تغییرکرده: {changed.map(step => step.title || "مرحله جدید").join("، ")}</p>}
          {removed.length > 0 && <p className="text-sm text-danger">مراحل حذف‌شده: {removed.map(step => step.title).join("، ")}</p>}
          <Field label="دلیل انتشار نسخه قالب">
            <textarea required minLength={3} maxLength={3000} rows={2} value={reason} onChange={event => setReason(event.target.value)} className="rounded-lg border border-border bg-card p-3"/>
          </Field>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Button type="submit" disabled={!rows.length || reason.trim().length < 3 || busy}>انتشار نسخه جدید قالب</Button>
        </section>
      </fieldset>
    </form>
  </section>;
}
