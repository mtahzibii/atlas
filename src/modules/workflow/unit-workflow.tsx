"use client";
import { SearchSelect } from "@/components/search-select";
import type { ReactNode } from "react";
import type { Event as DeviceEvent } from "../production/types";
import { selectedReviewer } from "./policy";
import { askDecision } from "@/components/decision-dialog";
import { PaginatedTable } from "@/components/ui/pagination";
import { LoadingState } from "@/components/ui/loading-state";
import { Toast } from "@/components/toast";
import { useCallback, useEffect, useRef, useState } from "react";
import { frameFile } from "@/modules/documents/upload-frame";
import dynamic from "next/dynamic";
const ChecklistPanel = dynamic(() => import("@/modules/checklists/panel").then(m => m.ChecklistPanel), {loading: () => <LoadingState/>});
import { Disclosure } from "@/components/ui/disclosure";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Check, ChevronDown, RefreshCw, Pencil } from "lucide-react";
import { Input } from "@/components/ui/input";
import { FileUpload } from "@/components/file-upload";
import { Field, Select } from "@/modules/tested-parts/controls";
import { requestJson } from "@/modules/auth/client";
import { persianDigits } from "@/lib/date";
import { canSignAsManager, actionNames, requiresApproval, isOrderReceipt, canRole, completed, dependenciesReady, stateNames, type StepDefinition } from "./policy";
import type { Step, WorkflowData } from "./types";
const automaticReason = "ثبت مرحله توسط انجام‌دهنده";
const orderUploadedNote = "فرم سفارش تولید بارگذاری شد";
const dateTime = new Intl.DateTimeFormat("fa-IR", { dateStyle: "long", timeStyle: "medium", timeZone: "Asia/Tehran" });

function orderFormNote(step: Step, note?: string) {
  return step.key === "ORDER" && note?.trim() === orderUploadedNote;
}

function EventTime({ date }: { date: string }) {
  return <time dateTime={date} className="whitespace-nowrap">{dateTime.format(new Date(date))}</time>;
}

function OrderFormLinks({ files }: { files: WorkflowData["unit"]["order"]["files"] }) {
  if (!files.length) return null;
  return <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">{files.map(file =>
    <a key={file.id} className="text-primary underline underline-offset-2" href={`/api/production/files/${file.id}`}>
      دریافت فرم سفارش تولید{files.length > 1 && ` · نسخه ${persianDigits(file.version)}`}
    </a>
  )}</div>;
}

type FinishValues = {orderNumber?:string;managerApproval?:boolean;notes:string;atpExecutor:string;atpConfirmed:boolean;files:File[]};
function stageTitle(step: Step) {
  return (step.definition as unknown as StepDefinition).title;
}
type DeviceHistory = {listedSerials?:string[];changeTitle?:string;event:DeviceEvent;title:string;content:ReactNode}[];
function decisionTone(action:string) {
  if(["APPROVE","WORKFLOW_APPROVE","PARTS_PLAN_APPROVE","PARTS_PLAN_APPROVED"].includes(action))return "bg-emerald-50 text-emerald-800";
  if(["REJECT","WORKFLOW_REJECT","PARTS_PLAN_REJECT"].includes(action))return "bg-rose-50 text-rose-800";
  return "";
}
function partHistory(history:DeviceHistory){
  const plans=new Map<string,DeviceHistory[number]>();
  const decisions=new Set<string>();
  const byTime=new Map<string,string|null>();
  const replaced=new Set(history.filter(d=>d.event.action==="COMPONENT_REPLACED").map(d=>d.event.before?.componentId).filter(Boolean));
  for(const item of history){
    const e=item.event;
    const id=e.after?.changeId;
    if(typeof id!=="string")continue;
    if(["PARTS_PLAN_REQUESTED","PARTS_PLAN_APPROVED"].includes(e.action))plans.set(id,item);
    if(["PARTS_PLAN_APPROVE","PARTS_PLAN_REJECT"].includes(e.action))decisions.add(id);
    if(["PARTS_PLAN_APPROVE","PARTS_PLAN_APPROVED"].includes(e.action))
      byTime.set(e.createdAt,byTime.has(e.createdAt)?null:id);
  }
  const batches=new Map<string,DeviceEvent[]>();
  const others:DeviceHistory=[];
  const legacy=new Map<string,string>();
  for(const item of history){
    const e=item.event;
    if(e.action==="PARTS_DRAFT" || e.action==="COMPONENT_REMOVED" && replaced.has(e.before?.componentId))continue;
    if(!["COMPONENT_INSTALLED","COMPONENT_REMOVED"].includes(e.action)){others.push(item);continue;}
    // PostgreSQL now() is constant within one transaction. Never group by a time window.
    const key=JSON.stringify([e.createdAt,e.createdById??e.createdBy.displayName,e.reason]);
    if(!legacy.has(key))legacy.set(key,e.id);
    const id=typeof e.after?.requestId==="string"?e.after.requestId:byTime.get(e.createdAt)??legacy.get(key)!;
    const batch=batches.get(id)??[];
    batch.push(e);
    batches.set(id,batch);
  }
  for(const [id,batch] of batches){
    const plan=plans.get(id);
    const first=batch[0];
    const title=batch.every(e=>e.action===first.action)?first.action==="COMPONENT_INSTALLED"?"افزودن قطعه":"حذف قطعه":"تغییر قطعات";
    const details=batch.filter(e=>!(plan?.changeTitle==="افزودن قطعه" && e.action==="COMPONENT_INSTALLED" &&
      typeof e.after?.serial==="string" && plan.listedSerials?.includes(e.after.serial)));
    const list=<ul className="divide-y divide-border">{details.map(e=>{
      const added=e.action==="COMPONENT_INSTALLED";
      const part=(added?e.after:e.before?.snapshot) as Record<string,unknown>|undefined;
      return <li key={e.id} className="flex flex-wrap items-baseline gap-x-2 py-1">
        {title==="تغییر قطعات"&&<span>{added?"افزودن":"حذف"}</span>}
        <bdi>{String(part?.partName||part?.rowKey||"قطعه")} {String(part?.partNumber||"")}</bdi>
        {part?.node==="A"||part?.node==="B"?<bdi>Node {part.node}</bdi>:null}
        <span className="text-muted-foreground">سریال <bdi>{String(part?.serial||"—")}</bdi></span>
      </li>;
    })}</ul>;
    if(plan){
      const index=others.indexOf(plan);
      others[index]={...plan,changeTitle:plan.changeTitle??title,content:<>{plan.content}{list}</>};
    }else others.push({event:{...first,after:{...first.after,requestId:id}},title,content:<><p>{first.reason?.replace(/^[A-Z_]+: /,"")}</p>{list}</>});
  }
  return {others,plans,decisions,batches};
}
type LogRow = {requestId?:string;tone?:string;id:string;stage:string;date:string;by:string;title:string;detail:ReactNode};

function ProductionHistory({data,deviceHistory}:{data:WorkflowData;deviceHistory:DeviceHistory}){
  const [filter,setFilter]=useState("");
  const rows:LogRow[]=[];
  const {others,plans,decisions,batches}=partHistory(deviceHistory);
  const stages=new Map<string,string>();
  const checklists: {step:Step;cycle:number}[]=[];
  const mirrors=new Set<string>();
  for(const run of data.runs){
    for(const step of run.steps){
      if(!stages.has(step.key))stages.set(step.key,stageTitle(step));
      const prefix=data.runs.length>1?"گردش "+persianDigits(run.cycle)+" · ":"";
      if(step.checklistBinding && step.attempt>0)checklists.push({step,cycle:run.cycle});
      const attached=new Set<string>();
      const submissions=new Map<number,string>();
      for(const event of step.events){
        const snapshot=event.after as {attempt?:number;requestId?:string}|null;
        if(event.action==="SUBMIT" && snapshot?.attempt!=null)submissions.set(snapshot.attempt,snapshot.requestId??event.id);
      }
      for(const [index,event] of step.events.entries()){
        mirrors.add(step.id+":"+event.action);
        const after=event.after as {requestId?:string;notes?:string;fileId?:string;attempt?:number;managerApproval?:boolean}|null;
        const review=event.action==="APPROVE" || event.action==="REJECT";
        const requestId=after?.requestId??(review?submissions.get(after?.attempt??-1):["SUBMIT","COMPLETE"].includes(event.action)?event.id:undefined);
        if(after?.requestId && (
          decisions.has(after.requestId) && ["RESET","APPROVE","SUBMIT","COMPLETE"].includes(event.action) ||
          (plans.has(after.requestId)||batches.has(after.requestId)) && ["START","SUBMIT"].includes(event.action)
        ))continue;
        const next=step.events[index+1];
        if(step.key==="ORDER" && event.action==="START" && event.reason===automaticReason &&
          next?.action==="COMPLETE" && next.createdById===event.createdById && next.reason===automaticReason)continue;
        const file=step.files.find(f=>f.id===after?.fileId);
        if(file)attached.add(file.id);
        const note=["SAVE","SUBMIT","COMPLETE"].includes(event.action) && !orderFormNote(step,after?.notes)?after?.notes:"";
        const reason=!review && event.reason===automaticReason ||
          event.action==="APPROVE" && ["بررسی و تأیید مرحله","تأیید مرحله"].includes(event.reason)?"":event.reason;
        const signed=event.action==="COMPLETE" && after?.managerApproval;
        const title=signed?"تأیید به عنوان مدیر تولید":event.action==="START"?(Number(after?.attempt)>1?"شروع مجدد":"شروع مرحله"):actionNames[event.action]??"تغییر مرحله";
        const text=[...new Set([file?.description,note,reason].filter(t=>t && t!==title))].join(" · ");
        rows.push({requestId,tone:decisionTone(signed?"APPROVE":event.action),id:event.id,stage:step.key,date:event.createdAt,by:event.createdBy.displayName,title:prefix+title,
          detail:review?reason||"بدون توضیحات":file?<><a className="text-primary underline" href={"/api/workflow/files/"+file.id}>{file.name}</a> {text}</>:text||"—"});
      }
      for(const file of step.files)if(!attached.has(file.id))rows.push({
        id:file.id,stage:step.key,date:file.createdAt,by:file.createdBy.displayName,title:prefix+"سند مرحله",
        detail:<><a className="text-primary underline" href={"/api/workflow/files/"+file.id}>{file.name}</a> {file.description}</>
      });
      if(!step.events.length && (step.completionMode==="HISTORICAL" || step.notes.trim() && !orderFormNote(step,step.notes))){
        rows.push({id:step.id,stage:step.key,date:step.endedAt??step.startedAt??"",by:step.performedBy?.displayName??"—",title:prefix+(step.completionMode==="HISTORICAL"?"تکمیل بر اساس سوابق":"یادداشت مرحله"),detail:orderFormNote(step,step.notes)?"—":step.notes||"—"});
      }
    }
  }
  for(const {event:e,title,content,changeTitle} of others){
    if(e.action.startsWith("WORKFLOW_") && mirrors.has(String(e.before?.stepId)+":"+e.action.slice(9)))continue;
    const reference=e.after?.changeId??e.after?.requestId;
    const requestId=typeof reference==="string"?reference:e.action.startsWith("COMPONENT_")||e.action==="PARTS_PLAN_APPROVED"?e.id:undefined;
    const stage=/^(COMPONENT_|PARTS_)/.test(e.action)?"PARTS":e.action.startsWith("ORDER_")?"ORDER":"general";
    if(!stages.has(stage))stages.set(stage,stage==="PARTS"?"قطعات":stage==="ORDER"?"سفارش":"عمومی دستگاه");
    const decision=["PARTS_PLAN_APPROVE","PARTS_PLAN_REJECT","WORKFLOW_APPROVE","WORKFLOW_REJECT"].includes(e.action);
    const comment=decision && (e.action.endsWith("REJECT") || !["تأیید تغییر قطعات","بررسی و تأیید مرحله","تأیید مرحله"].includes(e.reason))?e.reason:"";
    rows.push({requestId,tone:decisionTone(e.action),id:e.id,stage,date:e.createdAt,by:e.createdBy.displayName,title:changeTitle && e.action==="PARTS_PLAN_REQUESTED"?changeTitle:title,detail:decision?comment||"بدون توضیحات":content});
  }
  const visible=rows.filter(r=>!filter||r.stage===filter).sort((a,b)=>(Date.parse(b.date)||0)-(Date.parse(a.date)||0));
  return <section className="panel min-w-0 space-y-4 p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-semibold">مستندات مراحل تولید <span className="ms-2 text-xs font-normal text-muted-foreground">{persianDigits(visible.length)} رویداد</span></h2>
      <div className="flex w-full items-center gap-3 sm:w-auto">
      {filter && <button type="button" className="shrink-0 py-2 text-xs text-primary hover:underline" onClick={()=>setFilter("")}>همه مراحل</button>}
      <div className="min-w-0 flex-1 sm:w-72"><SearchSelect label="فیلتر مرحله" hideLabel value={filter} onChange={setFilter}
        options={[{value:"",label:"همه مراحل و رویدادها"},...Array.from(stages,([value,label])=>({value,label}))]}/></div></div>
    </div>
    {(!filter||filter==="ORDER") && <OrderFormLinks files={data.unit.order.files}/>}
    <PaginatedTable key={filter} className="w-full text-start text-xs leading-6 [&_th]:p-3 [&_td]:p-3 [&_th]:text-start"
      head={<thead className="bg-muted/50"><tr>{["زمان","مرحله","شناسه درخواست","رویداد","کاربر","جزئیات و مستندات"].map(t=><th key={t} scope="col">{t}</th>)}</tr></thead>}
      rows={visible.map(r=><tr key={r.id} className="border-b border-border align-top last:border-0 hover:bg-muted/30">
        <td className="text-muted-foreground">{r.date?<EventTime date={r.date}/>:"—"}</td>
        <td>{filter?stages.get(r.stage):<button type="button" className="text-start text-primary hover:underline" onClick={()=>setFilter(r.stage)}>{stages.get(r.stage)}</button>}</td>
        <td>{r.requestId?<bdi dir="ltr" title={r.requestId} className="font-mono text-xs text-slate-600">{r.requestId.replaceAll("-","").slice(0,12).toUpperCase()}</bdi>:"—"}</td>
        <td className="font-medium">{r.tone?<span className={"inline-flex rounded-lg px-2 py-1 "+r.tone}>{r.title}</span>:r.title}</td><td>{r.by}</td>
        <td dir="rtl" className="min-w-52 text-right whitespace-pre-wrap [overflow-wrap:anywhere]">{r.detail}</td>
      </tr>)}
      empty={<tr><td colSpan={6} className="py-8 text-center text-muted-foreground">رویدادی ثبت نشده است.</td></tr>}/>
    {checklists.filter(({step})=>!filter||step.key===filter).map(({step,cycle})=>
      <Disclosure key={step.id} onOpen={()=>setFilter(step.key)} title={"سوابق چک‌لیست · "+stageTitle(step)} meta={data.runs.length>1?"گردش "+persianDigits(cycle):undefined}>
        <ChecklistPanel stepId={step.id} attempt={step.attempt} readonly history/>
      </Disclosure>)}
  </section>;
}
const segmentColors: Record<string, string> = {
  APPROVED: "bg-emerald-700 text-white",
  SKIPPED: "bg-slate-500 text-white",
  FAILED: "bg-rose-700 text-white",
  PENDING_APPROVAL: "bg-amber-300 text-amber-950",
  IN_PROGRESS: "bg-primary text-white",
  NOT_STARTED: "bg-slate-200 text-slate-700",
};

function StageProgress({run, stopped}: {run: WorkflowData["runs"][number]; stopped: boolean}) {
  const {steps} = run;
  const [preview, setPreview] = useState<string | null>(null);
  const total = steps.length;
  if (!total) return <p className="panel p-4 text-sm">برای این گردش مرحله‌ای تعریف نشده است.</p>;

  const resolved = steps.filter(step => completed(step.status)).length;
  const skipped = steps.filter(step => step.status === "SKIPPED").length;
  const percent = Math.round(resolved * 100 / total);
  const current = steps.find(step => step.status === "FAILED")
    ?? steps.find(step => step.status === "IN_PROGRESS")
    ?? steps.find(step => step.status === "NOT_STARTED" && dependenciesReady(step.definition as unknown as StepDefinition, steps))
    ?? steps.find(step => step.status === "PENDING_APPROVAL");
  const selected = steps.find(step => step.id === preview) ?? current;
  const count = `${persianDigits(resolved)} از ${persianDigits(total)} مرحله`;

  return <section className="panel px-4 py-3 sm:px-5" aria-label="خلاصه پیشرفت تولید">
    <div className="flex items-center gap-4">
      <div role="progressbar" aria-label="پیشرفت مراحل" aria-valuemin={0} aria-valuemax={total}
        aria-valuenow={resolved} aria-valuetext={count} className="relative grid size-16 shrink-0 place-items-center">
        <svg viewBox="0 0 64 64" aria-hidden className="absolute inset-0 size-full -rotate-90" fill="none" strokeWidth="5">
          <circle cx="32" cy="32" r="28" stroke="var(--muted)"/>
          <circle cx="32" cy="32" r="28" pathLength="100" stroke="currentColor" strokeLinecap="round"
            strokeDasharray="100" strokeDashoffset={100 - percent}
            className="atlas-stage-ring text-emerald-500 transition-[stroke-dashoffset] duration-700 ease-out"/>
        </svg>
        <strong className="text-sm">{persianDigits(percent)}٪</strong>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <span className="text-sm font-semibold">{count}{skipped > 0 && ` · ${persianDigits(skipped)} مرحلهٔ غیرضروری`}</span>
          <span className="text-xs text-muted-foreground">گردش {persianDigits(run.cycle)} · نسخه قالب {persianDigits(run.template.version)}</span>
        </div>
        {selected ? <button type="button" className="mt-1 flex flex-wrap items-center gap-x-2 text-start text-sm leading-6 hover:underline"
          onClick={() => openStage(selected.id)}>
          <span className="font-medium text-primary">{stageTitle(selected)}</span>
          <span className="text-xs text-muted-foreground">{selected.status === "NOT_STARTED" && selected === current && !stopped ? "آماده شروع" : stateNames[selected.status]}</span>
        </button> : <p className="mt-1 text-sm text-muted-foreground">{resolved === total ? "پایان گردش تولید" : "در انتظار پیش‌نیازها"}</p>}
      </div>
    </div>
    <nav dir="rtl" aria-label="فهرست مراحل" aria-description="ترتیب مراحل از راست به چپ است"
      className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(1.625rem,1fr))] gap-x-1" onMouseLeave={() => setPreview(null)}>
      {steps.map((step, index) => {
        const label = `${persianDigits(index + 1)}. ${stageTitle(step)} · ${stateNames[step.status]}`;
        const active = step === current && !stopped;
        const color = active && step.status === "NOT_STARTED" ? segmentColors.IN_PROGRESS : segmentColors[step.status];
        return <button key={step.id} type="button" aria-label={label} title={label} aria-controls={"stage-" + step.id}
          aria-current={active ? "step" : undefined} onMouseEnter={() => setPreview(step.id)}
          onFocus={() => setPreview(step.id)} onBlur={() => setPreview(null)}
          onClick={() => {setPreview(null); openStage(step.id);}}
          className="group/segment relative flex h-10 min-w-0 items-center justify-center rounded">
          <span className={`relative h-1.5 w-full overflow-hidden rounded-full ${color}`}>
            {active && <span className="atlas-stage-glint absolute inset-0"/>}
          </span>
          {active && <span aria-hidden className="absolute size-8 rounded-full border-2 border-current text-primary motion-safe:animate-pulse"/>}
          <span aria-hidden className={`absolute grid size-6 place-items-center rounded-full text-xs font-bold tabular-nums ring-2 ring-card transition-transform group-hover/segment:scale-110 group-focus-visible/segment:scale-110 ${color}`}>
            {persianDigits(index + 1)}
          </span>
        </button>;
      })}
    </nav>
    <div dir="rtl" aria-hidden="true" className="-mt-1 flex items-center justify-between text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1">شروع <ArrowLeft size={15}/></span>
      <span className="inline-flex items-center gap-1"><ArrowLeft size={15}/> پایان</span>
    </div>
    {stopped && <p className="text-xs text-muted-foreground">در وضعیت فعلی، اجرای مراحل متوقف است.</p>}
  </section>;
}

function openStage(id: string) {
  const stage = document.getElementById(`stage-${id}`);
  if (stage instanceof HTMLDetailsElement) {
    stage.open = true;
    stage.querySelector("summary")?.focus({ preventScroll: true });
    stage.scrollIntoView({ block: "start" });
  }
}
function StepCard({step,data,busy,action,finish,mutate}:{step:Step;data:WorkflowData;busy:boolean;action:(step:Step,operation:string,values:unknown)=>Promise<void>;finish:(step:Step,values:FinishValues)=>Promise<void>;mutate:(fn:()=>Promise<unknown>)=>Promise<void>}) {
  const def=step.definition as unknown as StepDefinition, title=stageTitle(step);
  const [notes,setNotes]=useState(step.notes),[files,setFiles]=useState<File[]>([]),[atp,setAtp]=useState(step.atpExecutor),[confirmed,setConfirmed]=useState(step.atpConfirmed),[dirty,setDirty]=useState(false),[checklistReady,setChecklistReady]=useState(false);
  const ready=dependenciesReady(def,data.runs[0].steps), stopped=["PAUSED","CANCELLED","WAREHOUSE","DELIVERED"].includes(data.unit.status), owns=step.performedById===data.actorId;
  const execute=!stopped && data.canExecute && canRole(data.roleCodes,def.executorRoles), fresh=["NOT_STARTED","FAILED"].includes(step.status), editable=execute && ready && (fresh || owns && step.status==="IN_PROGRESS");
  const done=completed(step.status), first=step.key==="ORDER" && !step.checklistBinding && def.fileEnabled !== false, partsOnly=step.key==="PARTS" && !def.fileEnabled && !def.notesEnabled && !def.notesRequired && !step.checklistBinding, current=step.status==="IN_PROGRESS";
  const [number,setNumber]=useState<string|null>(null);
  const savedNumber=data.unit.order.productionNumber ?? "";
  const orderNumber=first && number?.trim()!==savedNumber ? number?.trim() ?? "" : "";
  const notesField=<Field label={"توضیحات "+title+(def.notesRequired ? " (الزامی)" : " (اختیاری)")}><textarea dir="rtl" required={def.notesRequired} minLength={def.notesRequired ? 3 : undefined} rows={2} maxLength={6000} value={notes} onChange={e=>setNotes(e.target.value)} className="min-h-16 w-full resize-y rounded-lg border border-border bg-card px-3 py-2 text-[13px] leading-6"/></Field>;
  const receiptFields=(upload:boolean,withNotes:boolean)=>(
    <div className="grid min-w-0 items-start gap-4 rounded-xl border border-border bg-muted/25 p-4 md:grid-cols-2">
      <div className="min-w-0 space-y-1">
        <Field label="شماره سفارش تولید">
          <Input dir="auto" className="h-11" maxLength={80} placeholder="مثلاً ۱۴۰۵/۱۲۳" value={number??savedNumber} onChange={e=>setNumber(e.target.value)}/>
        </Field>
        {orderNumber && <p className="text-xs text-muted-foreground">این شماره برای همه دستگاه‌های همین سفارش ثبت می‌شود.</p>}
      </div>
      {upload && <div className="grid min-w-0 gap-1.5 text-sm [&_button[aria-describedby]]:h-11">
        <span aria-hidden="true">فرم سفارش تولید</span>
        <FileUpload hideLabel label="فرم سفارش تولید" files={files} onChange={setFiles} disabled={busy}/>
      </div>}
      {withNotes && (def.notesEnabled ?? true) && <div className="min-w-0 md:col-span-2">{notesField}</div>}
    </div>
  );
  const supplement=first && ["APPROVED","NOT_STARTED"].includes(step.status) && ["WAREHOUSE","DELIVERED"].includes(data.unit.status);
  const prerequisites = !ready && !done
    ? data.runs[0].steps.filter(candidate => def.dependencies.includes(candidate.key) && !completed(candidate.status))
    : [];
  const historical=step.completionMode==="HISTORICAL";
  const pending = step.status==="PENDING_APPROVAL";
  const showUpload = !pending && (first
    ? step.attempt>1 || !data.unit.order.files.length
    : def.fileEnabled ?? (step.key !== "PARTS" && (!step.checklistBinding || step.key === "ATP")));
  const [managerApproval,setManagerApproval]=useState(false);
  const allowManager = selectedReviewer(data.actorId,data.roleCodes,def) && requiresApproval(def,step.position) && canSignAsManager(data.roleCodes,data.canApprove,def);
  const submitStep = <Button disabled={busy || dirty || !!step.checklistBinding && current && !checklistReady} type="submit">{isOrderReceipt(def,step.position) && (files.length || data.unit.order.files.length)?"ثبت فرم سفارش تولید":allowManager && managerApproval?"ثبت و تأیید مدیر تولید":requiresApproval(def,step.position)?"ارسال برای تأیید":"ثبت و تکمیل مرحله"}</Button>;
  async function returnForCorrection() {
    const message = done ? "با بازگشایی مرحله «"+title+"»، مراحل وابسته هم به بازبینی نیاز دارند. دلیل تغییر را وارد کنید." : "دلیل بازگشت مرحله «"+title+"» برای اصلاح را بنویسید.";
    const reason = await askDecision(message,true);
    if(reason) await action(step,"RESET",{reason}).catch(()=>{});
  }
  const date = step.endedAt ?? step.startedAt;
  const performer = step.performedBy?.displayName;
  const historicalParts = historical && step.key === "PARTS";
  const attemptFiles = step.files.filter(file => file.attempt === step.attempt);
  const workbook = historicalParts ? attemptFiles.filter(f => f.title === "لیست قطعات سامانه").at(-1) : undefined;
  const attachments = historicalParts ? attemptFiles.filter(f => f.title !== "لیست قطعات سامانه") : attemptFiles;
  const autoOrder=useRef(false);
  return <details id={"stage-"+step.id} onToggle={e=>{if(e.currentTarget.open&&first&&isOrderReceipt(def,step.position)&&!step.checklistBinding&&step.status==="NOT_STARTED"&&editable&&!busy&&data.unit.order.files.length&&!autoOrder.current){autoOrder.current=true;void finish(step,{notes,files:[],atpExecutor:atp,atpConfirmed:confirmed}).catch(()=>{autoOrder.current=false;});}}} className="group/stage scroll-mt-24 space-y-2 py-3"><summary className="flex cursor-pointer items-center gap-2"><h3 className="min-w-0 flex-1 text-sm font-semibold">{persianDigits(step.position+1)}. {title}</h3><span className={"inline-flex items-center shrink-0 gap-1 rounded-full px-2 py-1 text-xs "+(step.status==="APPROVED"?"bg-emerald-100 text-emerald-800":pending?"bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-300":step.status==="IN_PROGRESS"?"bg-sky-100 text-sky-800":step.status==="FAILED"?"bg-rose-100 text-rose-800":"bg-slate-100 text-slate-600")}>{step.status==="APPROVED" && <Check size={16} aria-hidden/>}{step.status==="APPROVED"?"انجام شده":step.status==="NOT_STARTED"?"شروع نشده":step.status==="IN_PROGRESS"?"در حال انجام":stateNames[step.status]}</span><ChevronDown size={16} aria-hidden className="shrink-0 text-muted-foreground group-open/stage:rotate-180"/></summary>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 empty:hidden">
      {first && <>
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground"><span>شناسه سفارش · <bdi className="font-medium text-foreground">{data.unit.order.number}</bdi></span>{savedNumber && !editable && !((historical || supplement) && data.canExecute && canRole(data.roleCodes,def.executorRoles)) && <span>شماره سفارش تولید · <bdi className="font-medium text-foreground">{savedNumber}</bdi></span>}</div>
        <OrderFormLinks files={data.unit.order.files}/>
        {data.canTransfer && <a className="text-xs text-primary hover:underline" href={"/units/"+data.unit.id+"?tab=operations"}>اتصال به سفارش مشتری در عملیات دستگاه</a>}
      </>}
      {(date || performer) && <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">{performer && <span>انجام‌دهنده: <strong>{performer}</strong></span>}{date && <span>{step.endedAt ? "زمان انجام" : "زمان شروع"}: <EventTime date={date}/></span>}</p>}
      {!def.required && !done && !pending && !stopped && data.canControl && <Button type="button" variant="outline" disabled={busy} onClick={async()=>{const reason=await askDecision("دلیل صرف‌نظر از مرحلهٔ اختیاری را وارد کنید.",true);if(reason?.trim())void action(step,"SKIP",{reason}).catch(()=>{});}}>صرف‌نظر از مرحله</Button>}
      {!historical && !supplement && !partsOnly && ready && step.status==="APPROVED" && data.canExecute && canRole(data.roleCodes,def.executorRoles) && (!stopped || data.unit.status==="WAREHOUSE") &&
        <Button type="button" compact variant="outline" disabled={busy} onClick={()=>void action(step,"REVISE",{reason:"ویرایش نسخه تأییدشده"}).then(()=>requestAnimationFrame(()=>{const el=document.getElementById("stage-"+step.id);if(el instanceof HTMLDetailsElement)el.open=true;})).catch(()=>{})}><Pencil size={14}/>ویرایش مرحله</Button>}
      {!ready && !done && <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm leading-7 text-muted-foreground">
        {prerequisites.length ? <>
          <span>پیش‌نیازهای تکمیل‌نشده:</span>
          <ul className="flex flex-wrap gap-x-3 gap-y-1">
            {prerequisites.map(prerequisite => <li key={prerequisite.id}>
              <a className="text-primary underline underline-offset-2" href={`/units/${data.unit.id}?tab=${prerequisite.key === "PARTS" ? "parts" : `steps#stage-${prerequisite.id}`}`} onClick={event => {
                if (!event.currentTarget.hash || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
                event.preventDefault();
                const hash = event.currentTarget.hash;
                if (window.location.hash !== hash) window.history.pushState(null, "", hash);
                openStage(prerequisite.id);
              }}>{stageTitle(prerequisite)}</a>
            </li>)}
          </ul>
        </> : <span>ابتدا مراحل پیش‌نیاز را تکمیل کنید.</span>}
      </div>}
    {!historical && step.key==="PARTS" && <Button asChild compact variant="outline"><a href={"/units/"+data.unit.id+(done || pending?"?tab=parts":"?tab=parts&entry=serial")}>{pending ? "مشاهده قطعات" : done ? "مشاهده و ویرایش" : "ثبت سریال قطعات"}</a></Button>}
    </div>
    {(historical || supplement) && <div className="space-y-3 rounded-lg bg-muted p-3">
      {historical && <p className="text-sm text-muted-foreground">تکمیل‌شده بر اساس سوابق تولید، بدون امضای فردی</p>}
      {workbook && <a className="block break-all text-sm text-primary underline" href={`/api/workflow/files/${workbook.id}`}>دریافت لیست قطعات · <bdi>{workbook.name}</bdi></a>}
      {data.canExecute && canRole(data.roleCodes,def.executorRoles) && (historicalParts || def.fileEnabled!==false && (first || def.fileRequired || def.fileEnabled)) &&
        <form className="space-y-2" onSubmit={async e=>{
          e.preventDefault();
          if((!files.length && !orderNumber) || busy)return;
          try {await finish(step,{orderNumber,notes,files,atpExecutor:"",atpConfirmed:false});setNumber(null);setFiles([]);}catch{/* reported by mutate */}
        }}>
          {first ? <>
            {receiptFields(true,false)}
            <div className="flex justify-end"><Button type="submit" disabled={(!files.length && !orderNumber)||busy}>{busy?"در حال ثبت…":"ثبت تغییرات سفارش"}</Button></div>
          </> : <FileUpload multiple={!historicalParts} accept={historicalParts ? ".xlsx,.xls" : undefined} label={historicalParts ? workbook ? "جایگزینی اکسل لیست قطعات" : "اکسل لیست قطعات" : def.fileTitle||"مدارک مرحله"} files={files} onChange={setFiles}
            disabled={busy} submitAction={<Button type="submit" disabled={!files.length || busy}>{busy ? "در حال ثبت…":"ثبت فایل"}</Button>}/>}
        </form>}
    </div>}
    {!partsOnly && editable && fresh && !first && <Button disabled={busy} onClick={()=>void action(step,"START",{reason:"شروع مرحله توسط انجام‌دهنده"}).catch(()=>{})}>شروع مرحله</Button>}
    {!partsOnly && editable && (first || current || step.status==="PENDING_APPROVAL") && <form onSubmit={async e=>{e.preventDefault();if(busy||dirty||step.checklistBinding&&current&&!checklistReady)return;try{await finish(step,{orderNumber,notes,files,managerApproval:allowManager && managerApproval,atpExecutor:atp,atpConfirmed:confirmed});setManagerApproval(false);setNumber(null);setFiles([]);}catch{}}}><fieldset disabled={busy || step.status==="PENDING_APPROVAL"} className="m-0 min-w-0 space-y-4 border-0 p-0">


      {first && receiptFields(showUpload,true)}
      {step.key==="ATP" && def.fileRequired && <><Field label="نام اجراکننده ATP"><Input value={atp} onChange={e=>setAtp(e.target.value)}/></Field><label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>فایل خروجی ATP را بررسی کردم</label></>}
    </fieldset>{step.checklistBinding && current && <div className="my-4"><ChecklistPanel stepId={step.id} attempt={step.attempt} stepRevision={step.revision} unitRevision={data.unit.revision} editable onDirtyChange={setDirty} onReadyChange={setChecklistReady} busy={busy} mutate={mutate}/></div>}{!first && (def.notesEnabled ?? (step.key!=="PARTS" || def.notesRequired)) && <fieldset disabled={busy || step.status==="PENDING_APPROVAL"} className="mt-4 min-w-0 border-0 p-0">{notesField}</fieldset>}
      <div className={first?"mt-3 flex flex-wrap items-center justify-end gap-3":"mt-4"}>
        {allowManager && <label className={first?"me-auto flex items-center gap-2 text-sm":"mb-3 flex items-center gap-2 text-sm"}><input type="checkbox" disabled={busy} checked={managerApproval} onChange={e=>setManagerApproval(e.target.checked)}/>تأیید به عنوان مدیر تولید</label>}
        {showUpload && !first ? (
          <FileUpload
            label={def.fileTitle || (first ? "فرم سفارش تولید" : "فایل مرحله " + title)}
            files={files} onChange={setFiles} disabled={busy}
            description={step.key === "DOCUMENTS" ? "لاگ‌های نصب، دستگاه و سایر لاگ‌های سامانه را اینجا اضافه کنید." : undefined}
            submitAction={submitStep}
          />
        ) : submitStep}
      </div>
      {dirty ? <p className="mt-2 text-xs text-warning">ابتدا تغییرات چک‌لیست را ذخیره کنید.</p> : step.checklistBinding && current && !checklistReady && <p className="mt-2 text-xs text-warning">برای تکمیل مرحله، تمام آیتم‌های مرتبط را انجام دهید و چک‌لیست را ذخیره کنید.</p>}</form>}
    {(!editable || done) && step.notes.trim() && !orderFormNote(step, step.notes) && <div className="flex flex-col gap-1.5 border-s-2 border-border ps-3 sm:flex-row sm:items-baseline sm:gap-4"><h4 className="shrink-0 text-xs font-medium text-muted-foreground">توضیحات مرحله</h4><p className="min-w-0 whitespace-pre-wrap break-words text-[13px] leading-6">{step.notes}</p></div>}
    {!historical && (done || pending) && step.key==="ATP" && <div className="rounded-lg bg-muted p-3 text-sm"><p>نام اجراکننده ATP: {step.atpExecutor || "—"}</p><p>فایل خروجی ATP: {step.atpConfirmed?"بررسی شده":"بررسی نشده"}</p></div>}{(done || pending) && attachments.length > 0 && <div className="space-y-2"><h4 className="font-semibold text-sm">فایل‌های ضمیمه</h4><div className="overflow-x-auto rounded-lg border border-border"><PaginatedTable className="w-full text-right text-sm" head={<thead className="bg-muted/50"><tr>{["فایل","توضیحات","ثبت‌کننده","تاریخ"].map(h=><th key={h} className="p-3">{h}</th>)}</tr></thead>} rows={attachments.map((f,index)=><tr key={f.id} className="border-t border-border"><td className="p-3"><a className="break-all text-primary underline" href={`/api/workflow/files/${f.id}`}>دریافت سند{attachments.length > 1 && ` ${persianDigits(index+1)}`}</a></td><td className="p-3">{f.description||"—"}</td><td className="p-3">{f.createdBy.displayName}</td><td className="p-3 whitespace-nowrap"><EventTime date={f.createdAt}/></td></tr>)} /></div></div>}{(done || pending) && step.checklistBinding && <Disclosure title={pending?"بررسی چک‌لیست ارسالی":"مشاهدهٔ چک‌لیست تکمیل‌شده"}><ChecklistPanel stepId={step.id} attempt={step.attempt} readonly/></Disclosure>}
    {done && step.events.some(e=>e.action==="COMPLETE" && (e.after as {managerApproval?:boolean}).managerApproval && (e.after as {attempt?:number}).attempt===step.attempt) && <p className="text-sm text-success">تأیید مدیر تولید · {performer}</p>}
    {step.approvedBy && done && <p className="text-xs leading-6 text-success">تأییدکننده: {step.approvedBy.displayName} · <EventTime date={step.endedAt!}/></p>}
    {data.canControl && !stopped && current && !owns &&
      <Button type="button" variant="outline" disabled={busy} onClick={()=>void returnForCorrection()}>بازگشت برای اصلاح</Button>}
    {execute && !pending && !owns && !fresh && !done && <p className="text-sm text-muted-foreground">این مرحله در اختیار {step.performedBy?.displayName ?? "انجام‌دهنده"} است.</p>}
  </details>;
}
export function UnitWorkflowPanel({ unitId, onChanged, documentsOnly = false, deviceHistory=[] }: { deviceHistory?:DeviceHistory; unitId: string; onChanged?: () => Promise<void>; documentsOnly?: boolean }) {
  const [data, setData] = useState<WorkflowData | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false); const generation = useRef(0);
  const load = useCallback(async () => { const v = ++generation.current; const value: WorkflowData = await requestJson(`/api/workflow/units/${unitId}`); if (v === generation.current) setData(value); return value; }, [unitId]);
  useEffect(()=>{
    if(!documentsOnly)return;
    const refresh=()=>void load().catch(e=>setError(e.message));
    window.addEventListener("focus",refresh);
    window.addEventListener("atlas-inbox-updated",refresh);
    return ()=>{window.removeEventListener("focus",refresh);window.removeEventListener("atlas-inbox-updated",refresh);};
  },[documentsOnly,load]);
  useEffect(() => { let active = true; setData(null); setError(""); setNotice(""); void load().catch(e => { if (active) setError((e as Error).message); }); return () => { active = false; generation.current++; }; }, [load]);
  useEffect(()=>{
    if(documentsOnly || !data?.runs[0]?.steps.some(s=>s.status==="PENDING_APPROVAL"))return;
    let checking=false;
    const refresh=async()=>{
      if(checking || busy || document.hidden)return;
      checking=true;
      try{
        const next:WorkflowData=await requestJson("/api/workflow/units/"+unitId);
        if(next.runs[0]?.id===data.runs[0].id && data.runs[0].steps.some(s=>s.status==="PENDING_APPROVAL" &&
          next.runs[0].steps.some(n=>n.id===s.id && n.status!==s.status)))setData(old=>old===data?next:old);
      }catch{/* Retry on focus. */}
      finally{checking=false;}
    };
    const timer=setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    return ()=>{clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[busy,data,documentsOnly,unitId]);
  async function mutate(fn: () => Promise<unknown>) { setBusy(true); setError(""); setNotice(""); try { await fn(); window.dispatchEvent(new Event("atlas-approvals")); await load(); await onChanged?.(); setNotice("تغییر مرحله با نام کاربر و تاریخچه ثبت شد."); } catch (e) { setError((e as Error).message); throw e; } finally { setBusy(false); } }
  const action = (step: Step, operation: string, values: unknown) => mutate(() => requestJson(`/api/workflow/steps/${step.id}`, "POST", { ...(values as object), action: operation, expectedRevision: step.revision, expectedUnitRevision: data!.unit.revision }));
  const finish=(step:Step,values:FinishValues)=>mutate(async()=>{
    let current=await requestJson("/api/workflow/units/"+unitId) as WorkflowData, stage=current.runs[0].steps.find(s=>s.id===step.id)!;
    if(current.unit.order.id!==data!.unit.order.id || (values.orderNumber && current.unit.order.revision!==data!.unit.order.revision) || stage.revision!==step.revision || current.unit.revision!==data!.unit.revision)throw new Error("اطلاعات مرحله تغییر کرده است؛ دوباره دریافت کنید.");
    const perform=async(operation:string,body:object)=>{await requestJson("/api/workflow/steps/"+stage.id,"POST",{action:operation,expectedRevision:stage.revision,expectedUnitRevision:current.unit.revision,reason:automaticReason,...body});current=await load();stage=current.runs[0].steps.find(s=>s.id===step.id)!;};
    const supplement=stage.key==="ORDER" && ["WAREHOUSE","DELIVERED"].includes(current.unit.status);
    if(!supplement && ["NOT_STARTED","FAILED"].includes(stage.status))await perform("START",{});
    const number=values.orderNumber;
    if(number && !values.files.length)await perform("ORDER_NUMBER",{number,orderRevision:current.unit.order.revision});
    for(const file of values.files){
      const first=stage.key==="ORDER",framed=frameFile(file,{description:""});
      const r=await fetch(first?"/api/production/orders/"+current.unit.order.id+"/files":"/api/workflow/steps/"+stage.id+"/files",{method:"POST",headers:{"Content-Type":"application/octet-stream","X-File-Name":encodeURIComponent(file.name),"X-File-Title":encodeURIComponent((stage.definition as unknown as StepDefinition).fileTitle || (stage.definition as unknown as StepDefinition).title),"X-Step-Revision":String(stage.revision),"X-Unit-Revision":String(current.unit.revision),...(first?{"X-Workflow-Step-Id":stage.id,...(number && file===values.files[0]?{"X-Order-Number":encodeURIComponent(number),"X-Order-Revision":String(current.unit.order.revision)}:{})}:{"X-File-Metadata-Bytes":String(framed.bytes)})},body:first?file:framed.body});const body=await r.json();if(!r.ok)throw new Error(body.error ?? "بارگذاری فایل انجام نشد.");current=await load();stage=current.runs[0].steps.find(s=>s.id===step.id)!;
    }
    if(supplement || stage.completionMode==="HISTORICAL" || stage.status==="APPROVED")return;
    const direct=!requiresApproval(stage.definition as unknown as StepDefinition,stage.position);
    await perform(direct?"COMPLETE":"SUBMIT",{managerApproval:values.managerApproval,reason:direct?automaticReason:"ارسال مرحله برای تأیید",notes:values.notes,atpExecutor:values.atpExecutor,atpConfirmed:values.atpConfirmed});
  });
  useEffect(() => {
    if (!data || documentsOnly) return;
    const hash = window.location.hash;
    const steps = data.runs[0]?.steps ?? [];
    const target = hash === "#next-stage"
      ? steps.find(s => !completed(s.status) && s.status!=="PENDING_APPROVAL" && dependenciesReady(s.definition as unknown as StepDefinition, steps))
      : steps.find(s => hash === `#stage-${s.id}`);
    if (!target) return;
    const frame = requestAnimationFrame(() => openStage(target.id));
    return () => cancelAnimationFrame(frame);
  }, [data, documentsOnly]);
  const run = data?.runs[0], stopped = ["PAUSED", "CANCELLED", "WAREHOUSE", "DELIVERED"].includes(data?.unit.status ?? "");
  if (documentsOnly) return <>
    {error && <p role="alert" className="rounded-lg border border-border p-3 text-sm text-danger">{error}</p>}
    {!data && !error && <LoadingState message="در حال دریافت مستندات مراحل…"/>}
    {data && <ProductionHistory data={data} deviceHistory={deviceHistory}/>}
  </>;
  return <section className="min-w-0 space-y-5">{error && <p role="alert" className="panel p-4 text-danger">{error}</p>}{notice && <Toast message={notice}/>}<div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">مراحل تولید</h2><Button variant="outline" disabled={busy} onClick={() => void load().then(() => setError("")).catch(e => setError((e as Error).message))} aria-label="به‌روزرسانی مراحل"><RefreshCw size={17} aria-hidden/></Button></div>
    {!data ? <LoadingState message="در حال دریافت مراحل…"/> : <>{!run && <p className="panel p-5 text-sm leading-8">برای این دستگاه گردش مراحل فعالی وجود ندارد. سوابق قدیمی ساخته یا تأیید خودکار نمی‌شوند.</p>}{run && <>
      <StageProgress key={run.cycle} run={run} stopped={stopped}/>
      <div className="panel divide-y divide-border px-4">
        {run.steps.map(s => <StepCard key={`${s.id}:${s.attempt}`} step={s} data={data} busy={busy} action={action} finish={finish} mutate={mutate}/>)}
      </div>
    </>}
  </>}
  </section>;
}
