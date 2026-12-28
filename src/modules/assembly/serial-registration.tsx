"use client";
import { LoadingState } from "@/components/ui/loading-state";
import { Toast } from "@/components/toast";
import { useEffect, useRef, useState } from "react";
import { Camera, Check, Info, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requestJson } from "@/modules/auth/client";
import { persianDigits } from "@/lib/date";
import { normalizeSerial, serialSchema } from "@/modules/tested-parts/policy";
import { canSignAsManager, requiresApproval, canRole, completed, dependenciesReady, type StepDefinition } from "@/modules/workflow/policy";
import type { WorkflowData } from "@/modules/workflow/types";
import { CameraScanner } from "./camera-scanner";
import { modelAllowed } from "./policy";
import type { AssemblyData, Match } from "./types";

import {NodeSelector} from "./node-selector";
import { SearchSelect } from "@/components/search-select";
import { exactLomModel,modelDisplay } from "./model-display";
import {nodeLabels,suggestedNode,type PartNode} from "./nodes";
function TestStatus({serial,tested}:{serial?:string|null;tested?:boolean}) {
  if (!serial || tested === undefined) return <span className="text-muted-foreground">—</span>;
  return <span className={tested ? "text-success" : "text-warning"}>{tested ? "تست شده" : "تست نشده"}</span>;
}
type Draft = { modelId?:string; serial?: string; selected?: boolean };
const orderRequiredMessage = "ابتدا مرحله دریافت سفارش تولید را تکمیل کنید.";
export function SerialRegistration({unitId,onChanged}:{unitId:string;onChanged?:()=>Promise<void>}) {
  const [data,setData]=useState<AssemblyData|null>(null),[flow,setFlow]=useState<WorkflowData|null>(null),[drafts,setDrafts]=useState<Record<string,Draft>>({}),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[checked,setChecked]=useState<{key:string;matches:Match[];failed?:boolean}|null>(null),[camera,setCamera]=useState<string|null>(null);

  const [editing,setEditing]=useState<{id:string;serial:string}|null>(null);
  const [selectedNode,setSelectedNode]=useState<PartNode|null>(null);
  const selector=useRef<HTMLDivElement>(null);
  const refs=useRef<Record<string,HTMLInputElement|null>>({});
  async function load(){const [parts,workflow]=await Promise.all([requestJson(`/api/assembly/units/${unitId}`),requestJson(`/api/workflow/units/${unitId}`)]);setData(parts);setFlow(workflow);}
  useEffect(()=>{void load().catch(e=>setError(e.message));},[unitId]);
  const [managerApproval,setManagerApproval]=useState(false);
  const step=flow?.runs[0]?.steps.find(s=>s.key==="PARTS"), definition=step?.definition as unknown as StepDefinition|undefined, pending=step?.status==="PENDING_APPROVAL";
  const draftId=data?.draft?.id;
  const pendingChange=data?.changes.find(c=>c.status==="PENDING" && c.baseVersion===data.plan.version);
  useEffect(()=>{
    if(!pending && !pendingChange)return;
    const refresh=()=>{if(!document.hidden && !busy)void load().catch(e=>setError(e.message));};
    const timer=setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    return ()=>{clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[unitId,pending,!!pendingChange,busy]);
  const additional = !!draftId || !!data?.plan.version && step?.status==="APPROVED" && !data.unit.partsLockedAt &&
    data.plan.rows.some(row=>row.quantity>data.components.filter(c=>!c.removedAt && c.rowKey===row.key).length);
  const done=!!step && (pending || completed(step.status)) && !additional;
  const simpleStep=!!step && !definition?.fileEnabled && !definition?.notesEnabled && !definition?.notesRequired && !step.checklistBinding && !completed(step.status);
  const review = !!step && !!definition && simpleStep && requiresApproval(definition,step.position);
  const allowManager = !!data?.canDirect && (!!draftId || additional || !data.canExecuteParts || review && !!flow && !!definition && canSignAsManager(flow.roleCodes,flow.canApprove,definition));
  const orderStep = flow?.runs[0]?.steps.find(s => s.key === "ORDER");
  const rows=(data?.draft?.rows??data?.plan.rows??[]).flatMap((row,ri)=>Array.from({length:row.quantity},(_,slot)=>{
    const key=`${row.key}:${slot}`,existing=data!.components.find(c=>!c.removedAt&&c.rowKey===row.key&&c.slot===slot && (!data?.draft || (c.snapshot as {categoryId?:string}).categoryId===row.categoryId && (!row.partModelId || row.variable || c.partModelId===row.partModelId))), models=data!.models.filter(m=>modelAllowed(row,m)&&(!row.partModelId||m.id===row.partModelId||row.variable));
    const draft=drafts[key]??{}, serial=normalizeSerial(draft.serial??""), selected=!row.optional||!!draft.selected||!!serial;
    const preset=models.find(m=>m.id===row.partModelId) ?? exactLomModel(row,models);
    const choose=!existing && row.variable && !row.partModelId && !preset && models.length>0;
    const picked=existing ? data!.models.find(m=>m.id===existing.partModelId) :
      preset ?? (choose ? models.find(m=>m.id===draft.modelId) : models.length===1 ? models[0] : undefined);
    const model=picked?.id ?? "";
    const display=modelDisplay(row,existing?.snapshot as {partName?:string;partNumber?:string}|undefined,choose?undefined:picked);
    const node=existing?((existing.snapshot as {node?:PartNode}).node??"unknown"):row.node??suggestedNode(row.quantity,slot);
    return {row,ri,slot,key,existing,display,choose,models,serial,model,selected,draft,node};
  }));
  const entries=rows.filter(r=>!r.existing&&r.selected&&r.model&&(r.row.serialPolicy!=="REQUIRED"||r.serial)).map(r=>({rowKey:r.row.key,slot:r.slot,node:data?.unit.dual?r.node:undefined,partModelId:r.model,serial:r.row.serialPolicy==="NONE"?"":r.serial}));
  const key=JSON.stringify(entries);
  useEffect(()=>{let live=true;setChecked(null);if(!entries.length||entries.length>500)return;const timer=setTimeout(()=>{void requestJson(`/api/assembly/units/${unitId}/check`,"POST",{draftId,entries:JSON.parse(key)}).then(r=>{if(live)setChecked({key,matches:r.matches});}).catch(()=>{if(live)setChecked({key,matches:[],failed:true});});},250);return()=>{live=false;clearTimeout(timer);};},[key,unitId,draftId]);
  const matches=checked?.key===key?checked.matches:[], checking=entries.length>0&&checked?.key!==key;
  const issues:string[]=[];
  if(!data||!flow)issues.push("اطلاعات مرحله هنوز در دسترس نیست.");
  else if(!done){
    if(!data.canManage||!data.proposal && definition && (!flow.canExecute||!canRole(flow.roleCodes,definition.executorRoles)))issues.push("مجوز ثبت این مرحله را ندارید.");
    if(definition && !dependenciesReady(definition,flow.runs[0].steps))issues.push(definition.dependencies.length===1 && definition.dependencies[0]==="ORDER" ? orderRequiredMessage : "ابتدا پیش‌نیازهای مرحله را در مراحل تولید تکمیل کنید.");
    if(data.unit.partsLockedAt||["PAUSED","CANCELLED","WAREHOUSE","DELIVERED"].includes(data.unit.status))issues.push("ثبت قطعات در وضعیت فعلی دستگاه مجاز نیست.");
    if(!data.proposal && step && !(additional && step.status==="APPROVED") && (!["NOT_STARTED","FAILED","IN_PROGRESS"].includes(step.status)||step.status==="IN_PROGRESS"&&step.performedById!==flow.actorId))issues.push("مرحله در اختیار شما نیست یا نیاز به بررسی مدیر دارد.");
    if(pendingChange)issues.push("در انتظار تأیید");
  }
  const missing=rows.filter(r=>!r.existing&&r.selected&&(!r.model||r.row.serialPolicy==="REQUIRED"&&!r.serial));
  const requiredSlots = rows.filter(row => row.selected || row.existing);
  // Keep the full set of slots for validation and submission, even when only one node is shown.
  const displayed=rows.filter(r=>!done||r.existing);
  const dual=data?.unit.dual;
  const serials=new Set<string>(),duplicates=new Set<string>();
  for(const entry of entries){
    if(!entry.serial)continue;
    if(serials.has(entry.serial))duplicates.add(entry.serial);
    serials.add(entry.serial);
  }
  const matchByKey=new Map(entries.map((entry,i)=>[entry.rowKey+":"+entry.slot,matches[i]]));
  function rowError(r:typeof rows[number]){
    if(r.existing||!r.selected)return;
    if(r.serial&&duplicates.has(r.serial))return "سریال تکراری است";
    if(r.serial&&!serialSchema.safeParse(r.serial).success)return "قالب سریال معتبر نیست";
    const match=matchByKey.get(r.key);
    if(match?.level==="ERROR")return match.message;
  }
  const groups=dual?(Object.keys(nodeLabels) as PartNode[]).flatMap(node=>{
    const slots=displayed.filter(r=>r.node===node);
    if(!slots.length&&(node==="unknown"||done))return [];
    const required=slots.filter(r=>r.selected||r.existing);
    return [{node,count:slots.length,total:required.length,ready:required.filter(r=>!missing.includes(r)&&!rowError(r)).length,
      errors:required.filter(r=>rowError(r)).length}];
  }):[];
  const active=groups.find(g=>g.node===selectedNode);
  const visibleRows=dual?displayed.filter(r=>r.node===active?.node):displayed;
  const slotLabels=new Map<string,string>();
  const totals=new Map<string,number>(),indexes=new Map<string,number>();
  const numbering=dual?visibleRows:rows;
  for(const {row} of numbering)totals.set(row.categoryId,(totals.get(row.categoryId)??0)+1);
  for(const {row,key} of numbering){
    const number=(indexes.get(row.categoryId)??0)+1;
    indexes.set(row.categoryId,number);
    if(totals.get(row.categoryId)!>1)slotLabels.set(key,"-"+number);
  }
  const nextGroup=active && groups.find(g=>g.node!==active.node&&g.ready<g.total);
  function choose(node:PartNode){
    setSelectedNode(node);
    selector.current?.scrollIntoView({block:"nearest"});
  }
  const firstMissingSerial = missing.find(row => (!dual||row.node===active?.node) && row.model && row.row.serialPolicy === "REQUIRED");
  const missingHere=missing.filter(r=>!dual||r.node===active?.node);
  if(missingHere.length)issues.push(`${persianDigits(missingHere.length)} جایگاه هنوز مدل یا سریال الزامی ندارد.`);
  if(dual&&active&&nextGroup&&!missingHere.length&&!active.errors)
    issues.push("برای ثبت نهایی، قطعات بخش "+nodeLabels[nextGroup.node]+" را تکمیل کنید.");
  if(entries.some(e=>e.serial&&!serialSchema.safeParse(e.serial).success))issues.push("قالب سریال یکی از قطعات معتبر نیست.");
  if(duplicates.size)issues.push("سریال تکراری وجود دارد.");
  if(entries.length>500)issues.push("حداکثر ۵۰۰ قطعه در یک ثبت مجاز است؛ برای ثبت این LOM با مدیر هماهنگ کنید.");
  if(matches.some(m=>m.level==="ERROR"))issues.push("خطاهای مشخص‌شده کنار سریال‌ها را اصلاح کنید.");
  if(checking&&entries.length<=500)issues.push("در حال بررسی سریال‌ها…");
  const update=(id:string,change:Draft)=>setDrafts(prev=>({...prev,[id]:{...prev[id],...change}}));
  const canCorrect=!pending && !pendingChange && !!data?.canManage&&!data.unit.partsLockedAt&&!["PAUSED","CANCELLED","WAREHOUSE","DELIVERED"].includes(data.unit.status);
  async function correct(componentId:string,partModelId:string){if(!editing||!data)return;setBusy(true);setError("");setNotice("");try{await requestJson(`/api/assembly/components/${componentId}`,"POST",{expectedRevision:data.unit.revision,action:"CORRECT",partModelId,serial:serialSchema.parse(editing.serial),reasonCode:"SCAN_CORRECTION",reason:"اصلاح سریال ثبت‌شده",disposition:"FREE"});setEditing(null);await load();await onChanged?.();setNotice("سریال قطعه اصلاح شد.");window.dispatchEvent(new Event("atlas-approvals"));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <section className="panel min-w-0 space-y-4 p-5"><div className="flex items-center justify-between"><h2 className="font-bold text-lg">ثبت سریال قطعات</h2><a className="text-sm text-primary" href={"/units/"+unitId+"?tab=parts"}>فهرست قطعات</a></div>
    {data?.draft && <p className="text-sm text-muted-foreground">پیش‌نویس تغییر قطعات · {data.draft.reason}</p>}{error&&<p role="alert" className="text-danger">{error}</p>}{notice&&<Toast message={notice}/>}{!data&&!error&&<LoadingState message="در حال دریافت قطعات دستگاه…"/>}{dual&&<><div ref={selector} className="scroll-mt-24"/><NodeSelector groups={groups} active={active?.node??null} choose={choose} disabled={busy||!!camera} done={!!done}/></>}
    {data && (!dual||active) && <div className="flex flex-wrap items-center gap-3 rounded-lg bg-muted/40 p-3 text-xs" aria-live="polite">{dual&&!done?<><span>با تغییر نود، ورودی‌ها تا زمانی که این فرم باز است حفظ می‌شوند.</span>
      </>:<span>{persianDigits(requiredSlots.length - missing.length)} از {persianDigits(requiredSlots.length)} جایگاه آماده یا ثبت‌شده</span>}{!dual && missing.length > 0 && <span className="text-muted-foreground">{persianDigits(missing.length)} ناقص</span>}{firstMissingSerial && <Button type="button" variant="outline" onClick={() => refs.current[firstMissingSerial.key]?.focus()}>رفتن به اولین سریال خالی</Button>}</div>}{data&&(!dual||active)&&<form onSubmit={async e=>{e.preventDefault();if(editing||issues.length||missing.length||busy||done)return;setBusy(true);setError("");try{const result=await requestJson(`/api/assembly/units/${unitId}/install`,"POST",{expectedRevision:data.unit.revision,entries,draftId,managerApproval:allowManager && managerApproval,completeStage:simpleStep});setDrafts({});await load();await onChanged?.();window.dispatchEvent(new Event("atlas-approvals"));setNotice(result.pending || review && data.canExecuteParts && !managerApproval ? "برای تأیید ارسال شد." : "قطعات ثبت شدند.");setManagerApproval(false);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}><fieldset disabled={busy || pending || !!pendingChange} className="m-0 min-w-0 border-0 p-0 space-y-4"><div className="overflow-x-auto rounded-lg border border-border"><table className="w-full text-right text-sm [&_tr>:last-child]:ps-5 [&_tr>:nth-last-child(2)]:pe-5 [&_td]:px-2.5 [&_td]:py-1.5 [&_td]:align-middle [&_th]:px-2.5 [&_th]:py-2"><thead><tr>{["قطعه / جایگاه","مدل قطعه",...(data.unit.dual?["محل استفاده"]:[]),"شماره سریال","وضعیت تست قطعه","وضعیت ثبت سریال"].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{dual&&!visibleRows.length&&<tr><td colSpan={6} className="py-6 text-center text-muted-foreground">برای این بخش هنوز قطعه‌ای تعریف نشده است.</td></tr>}{visibleRows.map((r,i)=>{const match=matchByKey.get(r.key);return <tr key={r.key} className="border-t border-border"><td><bdi>{r.row.categoryName}{slotLabels.get(r.key)}</bdi> <span className="whitespace-nowrap text-xs text-muted-foreground">({r.row.optional?"اختیاری":"الزامی"})</span>{r.row.optional&&!r.existing&&<label className="inline-flex items-center gap-1 px-1 text-xs"><input type="checkbox" checked={r.selected} onChange={e=>update(r.key,{selected:e.target.checked,serial:e.target.checked?r.draft.serial:""})}/>انتخاب</label>}</td><td className="min-w-52 max-w-sm">
        {r.display.name && <bdi className="block text-[13px] font-medium leading-5">{r.display.name}</bdi>}
        {(!r.display.name || r.display.number!=="—" && r.display.number!==r.display.name) &&
          <span className="block text-xs text-muted-foreground">{!r.existing && r.choose && r.display.number!=="—" && "مرجع · "}<bdi dir="ltr" className="font-mono">{r.display.number}</bdi></span>}
        {r.choose && <div className="mt-1">
          <SearchSelect hideLabel compactOptions label={"مدل دقیق "+r.row.categoryName+(slotLabels.get(r.key)??"")}
            disabled={!r.selected || busy || pending || !!pendingChange} value={r.model}
            onChange={modelId=>update(r.key,{modelId})}
            options={[{value:"",label:"انتخاب مدل دقیق"},...r.models.map(m=>({value:m.id,label:m.partNumber+" — "+m.name}))]}/>
        </div>}
      </td>
      {data.unit.dual&&<td><bdi className="whitespace-nowrap rounded-md bg-primary/10 px-2 py-1 text-xs font-medium text-primary">{nodeLabels[r.node]}</bdi></td>}<td className="w-[30%] min-w-44">{r.existing?r.existing.physicalPart?<div className="flex items-center gap-1.5">{editing?.id===r.existing.id?<><Input className="h-8 min-h-8 px-2" dir="ltr" autoFocus aria-label="سریال اصلاح‌شده" onKeyDown={e=>{
        if(e.key==="Escape"){e.preventDefault();setEditing(null);}
        if(e.key==="Enter"&&!e.nativeEvent.isComposing){
          e.preventDefault();
          if(serialSchema.safeParse(editing.serial).success && normalizeSerial(editing.serial)!==r.existing?.physicalPart?.serial)
            void correct(r.existing!.id,r.existing!.partModelId);
        }
      }} value={editing.serial} onChange={e=>setEditing({id:r.existing!.id,serial:e.target.value})}/><Button type="button" compact aria-label={"ذخیره سریال اصلاح‌شده"} disabled={!serialSchema.safeParse(editing.serial).success||normalizeSerial(editing.serial)===r.existing.physicalPart.serial} onClick={()=>void correct(r.existing!.id,r.existing!.partModelId)}><Check size={14}/>ذخیره</Button><Button type="button" variant="ghost" className="size-8 p-0" aria-label="انصراف" onClick={()=>setEditing(null)}><X size={16}/></Button></>:<><a className="min-w-0 break-all text-primary underline" dir="ltr" href={`/serials?serial=${encodeURIComponent(r.existing.physicalPart.serial)}`}>{r.existing.physicalPart.serial}</a>{canCorrect&&<Button disabled={!!editing} type="button" variant="ghost" className="size-8 p-0 text-primary hover:bg-primary/10" aria-label={`ویرایش سریال ${r.existing.physicalPart.serial}`} onClick={()=>{setEditing({id:r.existing!.id,serial:r.existing!.physicalPart!.serial})}}><Pencil size={16}/></Button>}</>}</div>:"بدون سریال":r.row.serialPolicy==="NONE"?"بدون سریال":<div className="flex items-center gap-1.5"><Button type="button" variant="outline" className="order-last size-8 p-0" aria-label="اسکن سریال" onClick={()=>setCamera(r.key)}><Camera size={16}/></Button><Input className="h-8 min-h-8 px-2" ref={el=>{refs.current[r.key]=el;}} aria-label={`سریال ردیف ${r.ri+1} جایگاه ${r.slot+1}`} dir="ltr" autoComplete="off" value={r.draft.serial??""} onChange={e=>update(r.key,{serial:e.target.value,selected:true})} onKeyDown={e=>{const tabForward = e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey;
                  if (e.key !== "Enter" && !tabForward) return;
                  const next = visibleRows.slice(i + 1).find(row => refs.current[row.key]);
                  if (e.key === "Enter" || next) e.preventDefault();
                  if (next) refs.current[next.key]?.focus();}}/></div>}</td><td className="whitespace-nowrap text-xs">
          {r.existing ? <TestStatus serial={r.existing.physicalPart?.serial} tested={Boolean(r.existing.physicalPart?.testedPart || r.existing.testVerified)}/>
            : <TestStatus serial={r.serial} tested={match ? !!match.testedPartId : undefined}/>}
        </td><td className="w-[18%] min-w-32 text-xs leading-5">{r.existing?<span className="text-success inline-flex gap-1"><Check size={15}/>ثبت‌شده</span>:rowError(r)?<span className="text-danger">{rowError(r)}</span>:match?.message?<span className={match.level==="ERROR"?"text-danger":match.level==="WARNING"?"text-warning":"text-success"}>{match.level==="OK"?"✓ ":""}{match.message}</span>:missing.includes(r)?<span className="text-warning">{r.model?"سریال لازم است":r.choose?"مدل دقیق را انتخاب کنید":"مدل را در بخش ویرایش قطعات مشخص کنید"}</span>:r.selected?"آماده ثبت":"اختیاری"}</td></tr>})}</tbody></table></div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
          <div aria-live="polite" className="min-w-0 grow basis-48 text-xs leading-5">
            {pendingChange || pending ? <p role="status" className="text-amber-900">در انتظار تأیید تغییرات قطعات</p> : done ? <p className="flex items-center gap-2 text-success"><Check size={16} aria-hidden/>مرحله ثبت قطعات تکمیل شده است.</p>
              : (issues.length > 0 || checked?.failed) && <div className="flex items-start gap-2 text-warning">
                <Info size={15} aria-hidden className="mt-0.5 shrink-0"/>
                <ul>
                  {issues.map(issue => <li key={issue}>{issue === orderRequiredMessage && orderStep
                    ? <a className="font-medium text-primary underline underline-offset-2" href={`/units/${unitId}?tab=steps#stage-${orderStep.id}`}>{issue}</a>
                    : issue}</li>)}
                  {checked?.failed && <li>بررسی لحظه‌ای در دسترس نیست؛ هنگام ثبت بررسی نهایی انجام می‌شود.</li>}
                </ul>
              </div>}
          </div>
          <div className="ms-auto flex flex-wrap items-center gap-2">
            {allowManager && !done && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={managerApproval} onChange={e=>setManagerApproval(e.target.checked)}/>تأیید به عنوان مدیر تولید</label>}
            {pendingChange || done ? <Button asChild><a href={`/units/${unitId}?tab=steps#next-stage`}>مرحله بعد</a></Button> : nextGroup && active?.ready===active?.total ?
              <Button key="continue" type="button" onClick={()=>choose(nextGroup.node)}>ادامه با <bdi>{nodeLabels[nextGroup.node]}</bdi></Button>
              : <Button key="submit" type="submit" disabled={busy || !!editing || issues.length > 0 || missing.length>0}>{(data.structuralDraft || review && data.canExecuteParts || !draftId && data.proposal && !data.canExecuteParts) && !managerApproval ? "ارسال برای تأیید" : allowManager && managerApproval ? "ثبت و تأیید مدیر تولید" : dual?"ثبت نهایی همه قطعات":"ثبت قطعات"}</Button>}
          </div>
        </div>
      </fieldset></form>}{camera&&<CameraScanner onScan={serial=>{update(camera,{serial:normalizeSerial(serial),selected:true});setCamera(null);}} onClose={()=>setCamera(null)}/>}</section>;
}
