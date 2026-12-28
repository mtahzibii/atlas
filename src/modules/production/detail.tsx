"use client";
import { canReceiveInWarehouse } from "./policy";
import { FileUpload } from "@/components/file-upload";
import { listHref } from "@/lib/list-navigation";
import { ProductionActions, canEditProduction } from "./row-actions";
import { ProductionStatus } from "./status-badge";
import { PaginatedTable } from "@/components/ui/pagination";
import { Disclosure } from "@/components/ui/disclosure";
import { LoadingState } from "@/components/ui/loading-state";
import { Toast } from "@/components/toast";
import { ChevronDown, FileText, Pencil, Server, CalendarDays, Network, LayoutDashboard, Workflow, Cpu, FolderClock, SlidersHorizontal } from "lucide-react";
import { stateNames as workflowStateNames } from "@/modules/workflow/policy";
import dynamic from "next/dynamic";
const UnitWorkflowPanel = dynamic(() => import("@/modules/workflow/unit-workflow").then(m => m.UnitWorkflowPanel), {loading: () => <LoadingState/>});
import { SerialRegistration } from "@/modules/assembly/serial-registration";
import { DeviceAttachments } from "@/modules/documents/context";
import {isSanGold} from "../assembly/nodes";
import { ImportedLom } from "./imported-lom";
import { UnitPartsPanel } from "@/modules/assembly/unit-parts-panel";
import { DatePicker } from "@/components/date-picker";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IpAddressInput } from "./ip-address-input";
import { Field, Select } from "@/modules/tested-parts/controls";
import { requestJson } from "@/modules/auth/client";
import { jalaliDate, persianDigits } from "@/lib/date";
import { currentJalaliDate } from "@/modules/tested-parts/policy";
import { canAllocateWithoutOrder, unitStatusNames } from "./policy";
import { emptyOptions, sendOrderFile, type Event, type Order, type ProductionOptions, type Unit } from "./types";
const actionNames:  Record<string, string> = { START: "ثبت شروع مونتاژ", PAUSE: "توقف تولید", RESUME: "ازسرگیری تولید", CANCEL: "لغو تولید", ASSIGN: "تخصیص مشتری", TRANSFER:"اتصال به سفارش مشتری", ALLOCATE:"تغییر هدف تولید", REPARENT: "تغییر والد DAE", DELIVER: "تحویل به مشتری", RETURN: "ثبت برگشت از مشتری" };
const eventNames: Record<string, string> = {PRODUCT_EDIT:"ویرایش تولید و محصول",DELIVERY_DATE:"اصلاح تاریخ تحویل",HISTORY_IMPORTED:"ورود اطلاعات پیشین دستگاه",HISTORY_DATES:"اصلاح تاریخ‌های تولید",HISTORY_HARDWARE:"اصلاح مشخصات سخت‌افزار",WORKFLOW_DOCUMENT:"تغییر سند مرحله",SET_STATUS:"تغییر وضعیت دستگاه",WORKFLOW_REVISE:"ویرایش مرحله",PARTS_DRAFT:"پیش‌نویس تغییر قطعات",LEGACY_WORKFLOW_STARTED:"انتقال به گردش جدید تولید",WORKFLOW_COMPLETE:"ثبت و تکمیل مرحله",DEVICES_ADDED:"افزودن دستگاه به سفارش",WORKFLOW_CHECKLIST:"ثبت چک‌لیست مرحله",WORKFLOW_RESET:"بازگرداندن مرحله توسط مدیر",WORKFLOW_START:"شروع تلاش مرحله",WORKFLOW_SAVE:"ثبت توضیحات مرحله",WORKFLOW_SUBMIT:"ارسال مرحله برای تأیید",WORKFLOW_APPROVE:"تأیید مرحله",WORKFLOW_REJECT:"برگشت مرحله برای اصلاح",WORKFLOW_FAIL:"عدم موفقیت مرحله",WORKFLOW_SKIP:"غیرضروری شدن مرحله با دلیل مدیر",WORKFLOW_FILE:"بارگذاری سند مرحله",WORKFLOW_TEMPLATE_APPLIED:"ایجاد گردش تازه تولید", COMPONENT_INSTALLED:"نصب قطعه", COMPONENT_REMOVED:"خروج قطعه", COMPONENT_REPLACED:"نصب قطعه جایگزین", PARTS_PLAN_REQUESTED:"درخواست تغییر LOM", PARTS_PLAN_APPROVED:"تأیید تغییر LOM", PARTS_PLAN_APPROVE:"تأیید تغییر LOM", PARTS_PLAN_REJECT:"رد تغییر LOM", ORDER_UPDATED:"ویرایش مشخصات سفارش", ...actionNames, CREATED: "ایجاد دستگاه", ORDER_CREATED: "ثبت سفارش", METADATA_UPDATED: "ویرایش مشخصات", ORDER_PAUSE: "توقف سفارش", ORDER_RESUME: "ازسرگیری سفارش", ORDER_CANCEL: "لغو سفارش", CUSTOMER_ASSIGNED: "تخصیص مشتری", PARENT_CHANGED: "تغییر DPE والد", EXPANSION_LINKED: "اتصال DAE", EXPANSION_UNLINKED: "جداکردن DAE", ORDER_FORM_UPLOADED: "بارگذاری نسخه فرم سفارش" };
function describeEvent(e:Event,options:ProductionOptions){
    e={...e,after:e.after??{}};
    const meta = `${jalaliDate(e.createdAt)} · ${new Date(e.createdAt).toLocaleTimeString("fa-IR",{timeZone:"Asia/Tehran"})} · ${e.createdBy.displayName}${e.unit ? ` · ${e.unit.identifier}` : typeof e.after.identifier === "string" ? ` · ${e.after.identifier}` : ""}`;
    const serialChange=e.action==="COMPONENT_REPLACED" && e.reason?.startsWith("SCAN_CORRECTION");
    const title = serialChange?"اصلاح سریال قطعه":eventNames[e.action] ?? e.action;
    type Row={key:string;proposedEntries?:{serial?:string}[];partNumber?:string;partName?:string;categoryName?:string;quantity:number;node?:string};
    const before=(Array.isArray(e.before?.rows)?e.before.rows:[]) as Row[];
    const after=(Array.isArray(e.after.rows)?e.after.rows:[]) as Row[];
    const renderPart=(row?:Row)=>row?<span dir="rtl" className="inline-flex flex-wrap items-baseline gap-x-1.5">
      {row.categoryName&&<bdi>{row.categoryName}</bdi>}
      <bdi>{row.partNumber||row.partName||"—"}</bdi>
      {row.node&&<bdi>{row.node}</bdi>}
      <bdi dir="rtl" className="whitespace-nowrap text-muted-foreground">{persianDigits(row.quantity)} عدد</bdi>
    </span>:"—";
    const diff=Array.isArray(e.before?.rows) && Array.isArray(e.after.rows) ?
      [...new Set([...before,...after].map(r=>r.key))].flatMap(key=>{
        const old=before.find(r=>r.key===key), next=after.find(r=>r.key===key);
        const label=(r?:Row)=>r?[r.categoryName,r.partNumber||r.partName||"—",r.node,r.quantity+" عدد"].filter(Boolean).join(" · "):"—";
        if(label(old)===label(next))return [];
        return [{key,serials:next?.proposedEntries?.map(e=>e.serial).filter(Boolean).join("، "),kind:!old?"افزودن قطعه":!next?"حذف قطعه":old.quantity!==next.quantity?"تغییر تعداد":"تغییر مدل",from:renderPart(old),to:renderPart(next)}];
      }):[];
    const previous = e.before?.snapshot as {partName?:string;partNumber?:string;serial?:string}|undefined;
    const content = <>{e.reason && e.reason!==title && <p dir="rtl" className="text-right">{e.reason.replace(/^[A-Z_]+: /,"")}</p>}
      {diff.length>0 && diff.every(d=>d.kind==="افزودن قطعه")?
        <ul className="divide-y divide-border">{diff.map(d=><li key={d.key} className="py-1">
          {d.to}{d.serials&&<span className="ms-2 text-muted-foreground">سریال <bdi>{d.serials}</bdi></span>}
        </li>)}</ul>:diff.length>0&&<ul className="divide-y divide-border">{diff.map(d=><li key={d.key} className="grid gap-1 py-2 sm:grid-cols-[7rem_1fr_1fr]">
        <strong>{d.kind}</strong><span>قبلی · {d.from}</span><span>جدید · {d.to}</span>
      </li>)}</ul>}
      {previous && <p>قطعه قبلی · <bdi>{previous.partName} {previous.partNumber}</bdi> · سریال <bdi>{previous.serial || "—"}</bdi></p>}
      {e.action.startsWith("COMPONENT_") && "serial" in e.after && <p>قطعه ثبت‌شده · <bdi>{String(e.after.partName??"")} {String(e.after.partNumber??"")}</bdi> · سریال <bdi>{String(e.after.serial || "—")}</bdi></p>}{e.before?.status !== undefined && <p>وضعیت قبل: {unitStatusNames[String(e.before.status)] ?? workflowStateNames[String(e.before.status)] ?? String(e.before.status)}</p>}{e.after.status !== undefined && <p>وضعیت بعد: {unitStatusNames[String(e.after.status)] ?? workflowStateNames[String(e.after.status)] ?? String(e.after.status)}</p>}{"customerId" in e.after && <p><span className="mb-1 block text-xs text-muted-foreground">مشتری</span>{options.customers.find(c => c.id === e.before?.customerId)?.name ?? "بدون مشتری"} ← {options.customers.find(c => c.id === e.after.customerId)?.name ?? "بدون مشتری"}</p>}{"currentOrderId" in e.after && <p>سفارش: {options.orders?.find(o=>o.id===e.before?.currentOrderId)?.number ?? "بدون سفارش"} ← {options.orders?.find(o=>o.id===e.after.currentOrderId)?.number ?? "بدون سفارش"}</p>}{"purposeId" in e.after && <p><span className="mb-1 block text-xs text-muted-foreground">هدف تولید</span>{options.purposes.find(p=>p.id===e.after.purposeId)?.name??"—"}</p>}{"parentId" in e.after && <p>والد جدید: {options.parents.find(p => p.id === e.after.parentId)?.identifier ?? "بدون والد"}</p>}</>;
    const changeTitle=diff.length && diff.every(d=>d.kind===diff[0].kind)?diff[0].kind:undefined;
    return {title,meta,content,changeTitle,listedSerials:diff.flatMap(d=>d.serials?.split("، ")??[])};
}
function Timeline({events,options}:{events:Event[];options:ProductionOptions}){
  return <ol className="space-y-3">{events.map(e=>{
    const {title,meta,content}=describeEvent(e,options);
    return <li key={e.id} className="rounded-xl border border-border p-4 text-sm leading-8"><p className="text-xs text-muted-foreground">{meta}</p><strong>{title}</strong>{content}</li>;
  })}</ol>;
}
const transferDestination = "TRANSFER_TO_CUSTOMER";
type TransferSelection = { customerId: string; targetOrderId: string };
const emptyTransfer: TransferSelection = { customerId: "", targetOrderId: "" };

function TransferFields({ options, selection, onChange, sourceOrderId, excludeCustomerId, suffix = "" }: {
  options: ProductionOptions;
  selection: TransferSelection;
  onChange: (selection: TransferSelection) => void;
  sourceOrderId?: string | null;
  excludeCustomerId?: string | null;
  suffix?: string;
}) {
  const orders = options.orders?.filter(order => order.customerId === selection.customerId &&
    order.id !== sourceOrderId && order.canReceiveTransfer !== false) ?? [];
  return <div className="space-y-2">
    <Select searchable label={`مشتری جدید${suffix}`} value={selection.customerId}
      onChange={customerId => onChange({ customerId, targetOrderId: "" })}>
      <option value="">انتخاب مشتری</option>
      {options.customers.filter(customer => customer.active && customer.id !== excludeCustomerId)
        .map(customer => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
    </Select>
    {!!selection.customerId && <Select label={`سفارش مشتری${suffix}`} disabled={!orders.length}
      value={selection.targetOrderId} onChange={targetOrderId => onChange({ ...selection, targetOrderId })}>
      <option value="">انتخاب سفارش</option>
      {orders.map(order => <option key={order.id} value={order.id}>{order.number}</option>)}
    </Select>}
    {!!selection.customerId && !orders.length && <p role="status" className="text-sm text-warning">
      این مشتری سفارش تولید قابل انتخاب ندارد. ابتدا برای او سفارش تولید ایجاد کنید.
    </p>}
  </div>;
}

const summaryGrid = "grid grid-cols-2 gap-x-5 gap-y-4 text-sm lg:grid-cols-4 lg:gap-x-8 [&>div]:min-w-0 [&_dt]:mb-1.5 [&_dt]:text-xs [&_dt]:text-muted-foreground [&_dd]:font-medium [&_dd]:leading-6 [&_dd]:tabular-nums [&_dd]:[overflow-wrap:anywhere]";
const deviceTabs = [
  ["summary","خلاصه",LayoutDashboard],
  ["steps","مراحل تولید",Workflow],
  ["parts","قطعات",Cpu],
  ["documents","مستندات و تاریخچه",FolderClock],
  ["operations","عملیات دستگاه",SlidersHorizontal]
] as const;

function SummaryEdit({unit,delivery=false,busy,run}:{unit:Unit;delivery?:boolean;busy:boolean;run:(path:string,body:unknown)=>Promise<void>}){
  const [open,setOpen]=useState(false);
  const title=delivery?"تاریخ تحویل به مشتری":"تولید و محصول";
  const [brand,setBrand]=useState(unit.productSnapshot.chassisBrand??"");
  const [controller,setController]=useState(unit.productSnapshot.controllerModel??"");
  const [start,setStart]=useState(unit.productionStartedAt?currentJalaliDate(new Date(unit.productionStartedAt)):"");
  const [end,setEnd]=useState(unit.completedAt?currentJalaliDate(new Date(unit.completedAt)):"");
  const [date,setDate]=useState(unit.deliveredAt?currentJalaliDate(new Date(unit.deliveredAt)):"");
  if(!open)return <button type="button" className="ms-auto inline-flex items-center gap-1 text-xs text-primary hover:underline" onClick={()=>setOpen(true)}><Pencil size={14}/>ویرایش {title}</button>;
  return <form className="w-full space-y-4 rounded-xl border border-border bg-muted/30 p-4" onSubmit={async e=>{
    e.preventDefault();
    try{await run("/api/production/units/"+unit.id+"/actions",{expectedRevision:unit.revision,...(delivery?{action:"HANDOFF",status:"DELIVERED",deliveredAt:date}:{action:"SUMMARY",chassisBrand:brand,controllerModel:controller,start,end})});setOpen(false)}catch{}
  }}>
    {delivery?<DatePicker label="تاریخ تحویل به مشتری" value={date} onChange={setDate}/>:<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      <Field label="برند شاسی"><Input value={brand} maxLength={120} onChange={e=>setBrand(e.target.value)}/></Field>
      <Field label="کنترلر"><Input value={controller} maxLength={160} onChange={e=>setController(e.target.value)}/></Field>
      <DatePicker label="شروع مونتاژ" value={start} onChange={setStart}/>
      <DatePicker label="اتمام تولید" value={end} onChange={setEnd}/>
    </div>}
    <div className="flex gap-2"><Button type="submit" disabled={busy||(delivery?!date:!!((unit.productionStartedAt&&!start)||(unit.completedAt&&!end)))}>ذخیره تغییرات</Button>
    <Button type="button" variant="outline" disabled={busy} onClick={()=>setOpen(false)}>انصراف</Button></div>
  </form>;
}
function ActionForm({ unit, order, options, busy, run, assignment=false }: { assignment?:boolean; unit?: Unit; order?: Order; options: ProductionOptions; busy: boolean; run: (path: string, body: unknown) => Promise<void> }) {
  const [action, setAction] = useState(""), [reason, setReason] = useState(""), [purposeId, setPurposeId] = useState(""), [parentId, setParentId] = useState(""), [confirmed, setConfirmed] = useState(false);
  const [devicePurposes, setDevicePurposes] = useState<Record<string, string>>({});
  const [transfer, setTransfer] = useState<TransferSelection>(emptyTransfer);
  const [deviceTransfers, setDeviceTransfers] = useState<Record<string, TransferSelection>>({});
  const transferringUnit = action === "TRANSFER" || (action === "ALLOCATE" && purposeId === transferDestination);
  const incompleteTransfer = transferringUnit && (!transfer.customerId || !transfer.targetOrderId);
  const cancellingOrder = !!order && action === "CANCEL";
  const allocatingUnit = !!unit && ["ALLOCATE", "TRANSFER"].includes(action);
  const allocationPurposes = options.purposes.filter(canAllocateWithoutOrder);
  const hasDeliveredDevice = order?.units.some(device => device.status === "DELIVERED");
  const allocations = cancellingOrder ? order.units.map(device => {
    const destination = devicePurposes[device.id] ?? "";
    return destination === transferDestination
      ? { unitId: device.id, ...(deviceTransfers[device.id] ?? emptyTransfer) }
      : { unitId: device.id, purposeId: destination };
  }) : [];
  const incompleteAllocations = allocations.some(allocation => "targetOrderId" in allocation
    ? !allocation.customerId || !allocation.targetOrderId
    : !allocation.purposeId);
  const actions: string[] = [];
  const [deliveryDate,setDeliveryDate]=useState("");
  const handoff=unit && options.canDeliver && ((unit.status==="WAREHOUSE" && action==="DELIVER") || (canReceiveInWarehouse(unit.status) && action==="STATUS:WAREHOUSE"));
  if (unit) {
    if (options.canManage && ["WAITING", "RETURNED"].includes(unit.status)) actions.push("START");
    if(options.canDeliver && !options.canControl){
      if(unit.status==="WAREHOUSE")actions.push("DELIVER");
      if(canReceiveInWarehouse(unit.status))actions.push("STATUS:WAREHOUSE");
    }
    if (options.canControl) {
      actions.length=0;
      for(const status of Object.keys(unitStatusNames)){
        if(status!==unit.status)actions.push(status==="CANCELLED"?"CANCEL":status==="DELIVERED"?"DELIVER":"STATUS:"+status);
      }
      actions.push("TRANSFER");
      if(unit.unitType==="DAE")actions.push("REPARENT");
    }
  } else if (order && options.canControl && !order.events?.some(event => event.action === "ORDER_CANCEL")) {
    if (order.units.some(u => ["WAITING", "IN_PRODUCTION", "RETURNED"].includes(u.status))) actions.push("PAUSE");
    if (order.units.some(u => u.status === "PAUSED")) actions.push("RESUME");
    actions.push("CANCEL");
  }
  const choices = actions;
  const statusOnly = unit && !assignment;
  const destinations: Record<string,string> = {
    START:"IN_PRODUCTION", PAUSE:"PAUSED", RESUME:unit?.pausedFromStatus ?? "",
    CANCEL:"CANCELLED", DELIVER:"DELIVERED", RETURN:"RETURNED"
  };
  if (!choices.length) return statusOnly ? <div className="panel space-y-3 p-5"><h2 className="font-bold">وضعیت فعلی · {unitStatusNames[unit.status]}</h2><p className="text-sm text-muted-foreground">در وضعیت فعلی، تغییر دیگری با دسترسی شما امکان‌پذیر نیست.</p></div> : null;
  return <form className="panel p-5" onSubmit={async e => { e.preventDefault(); if (incompleteTransfer || (cancellingOrder && (incompleteAllocations || hasDeliveredDevice))) return; try { await run(`/api/production/${unit ? "units" : "orders"}/${unit?.id ?? order!.id}/actions`, handoff && unit ? {expectedRevision:unit.revision,action:"HANDOFF",status:action==="DELIVER"?"DELIVERED":"WAREHOUSE",reason,...(action==="DELIVER"&&deliveryDate?{deliveredAt:deliveryDate}:{})} : { expectedRevision: unit?.revision ?? order!.revision, action: action.startsWith("STATUS:")?"SET_STATUS":transferringUnit ? "TRANSFER" : action, targetStatus:action.split(":")[1], reason, ...(transferringUnit ? transfer : action === "ALLOCATE" ? {purposeId} : {}), ...(action === "REPARENT" ? { parentId: parentId || null } : {}), confirmCancellation: confirmed, ...(cancellingOrder ? { allocations } : {}) }); setReason(""); setConfirmed(false); setAction(""); setDevicePurposes({}); setDeviceTransfers({}); setTransfer(emptyTransfer); setPurposeId(""); } catch {} }}><fieldset disabled={busy} className="m-0 space-y-4 border-0 p-0"><h2 className="text-lg font-bold">{statusOnly ? "تغییر وضعیت دستگاه" : unit ? "تخصیص دستگاه" : "عملیات سفارش"}</h2>{statusOnly && <p className="text-sm">وضعیت فعلی · <strong>{unitStatusNames[unit.status]}</strong></p>}<Select label={statusOnly?"وضعیت جدید":"انتخاب عملیات"} value={action==="ALLOCATE"?"PURPOSE:"+purposeId:action} onChange={v => { const purpose=v.startsWith("PURPOSE:");setAction(purpose?"ALLOCATE":v); setConfirmed(false); setTransfer(emptyTransfer); setPurposeId(purpose?v.slice(8):""); }}><option value="">{statusOnly?"انتخاب وضعیت جدید":"انتخاب عملیات"}</option>{choices.map(a => <option key={a} value={a}>{a.startsWith("STATUS:")?unitStatusNames[a.slice(7)]:order && a === "CANCEL" ? "لغو سفارش" : statusOnly && destinations[a] ? unitStatusNames[destinations[a]] : actionNames[a]}</option>)}
    {unit && options.canControl && allocationPurposes.map(p=><option key={p.id} value={"PURPOSE:"+p.id}>{p.name}</option>)}</Select>
    {unit?.status==="DELIVERED" && allocatingUnit && <p className="text-sm text-warning">با تغییر مقصد، بازگشت دستگاه و زیرمجموعه‌های تحویل‌شده نیز ثبت می‌شود.</p>}
    {transferringUnit && <TransferFields options={options} sourceOrderId={unit?.currentOrderId} selection={transfer}
      excludeCustomerId={action === "ALLOCATE" ? unit?.customerId : undefined} onChange={setTransfer}/>}
    {["TRANSFER","ALLOCATE"].includes(action) && unit?.unitType === "DPE" &&
      <p className="text-xs text-muted-foreground">DAEهای متصل نیز همراه دستگاه تخصیص می‌یابند.</p>}
    {action === "REPARENT" && <><Select label="DPE والد جدید" value={parentId} onChange={setParentId}><option value="">بدون والد (فقط پیش‌تولید)</option>{options.parents.filter(p => (p.customerId === unit?.customerId || unit?.purpose.code === "PREPRODUCTION" && !unit.customerId)).map(p => <option key={p.id} value={p.id}>{p.identifier} · شناسه تولید {p.identifierSequence} — {options.customers.find(c => c.id === p.customerId)?.name ?? "بدون مشتری"}</option>)}</Select><p className="text-xs leading-7 text-warning">کارت MiniSAS و کابل سمت DPE را بررسی کنید. اتصال DAE پیش‌تولید به DPE مشتری، تخصیص آن را نیز ثبت می‌کند.</p></>}
    {allocatingUnit && <p className="rounded-lg border border-border bg-muted/40 p-3 text-xs leading-6 text-muted-foreground">این عملیات مقصد دستگاه را تغییر می‌دهد و در مستندات مراحل تولید ثبت می‌شود.</p>}
    {cancellingOrder && <section className="space-y-3 rounded-xl border border-danger/30 bg-red-50/40 p-4">
      <p className="text-xs leading-6 text-danger">پس از ثبت لغو، هر دستگاه به مقصد انتخاب‌شده منتقل می‌شود و سفارش لغوشده در تاریخچه باقی می‌ماند.</p>
      <h3 className="text-sm font-semibold">تعیین مقصد دستگاه‌ها</h3>
      {order.units.length === 0 ? <p className="text-sm text-muted-foreground">این سفارش دستگاه تخصیص‌یافته‌ای ندارد.</p> : <>
        <p className="text-sm text-muted-foreground">برای هر دستگاه هدف تخصیص بعد از لغو سفارش را انتخاب کنید. دستگاه‌های DPE و DAE متصل باید مقصد یکسانی داشته باشند.</p>
        {hasDeliveredDevice && <p role="status" className="text-sm text-danger">قبل از لغو، برگشت دستگاه‌های تحویل‌شده را در شناسنامه آن‌ها ثبت کنید.</p>}
        <ul className="max-h-96 divide-y divide-border overflow-y-auto pe-1">
          {order.units.map(device => <li key={device.id} className="grid items-center gap-2 py-3 sm:grid-cols-2">
            <div className="min-w-0 text-sm">
              <a className="break-all text-primary underline" href={`/units/${device.id}`}><bdi>{device.identifier}</bdi> · شناسه تولید {device.identifierSequence}</a>
              <p className="text-xs text-muted-foreground"><ProductionStatus status={device.status}/>{device.parent && <> · والد <bdi>{device.parent.identifier}</bdi></>}</p>
            </div>
            <div className="space-y-2"><Select label={`مقصد دستگاه ${device.identifier}`} disabled={device.status === "DELIVERED"}
              value={devicePurposes[device.id] ?? ""} onChange={value => {
                setDevicePurposes(current => ({ ...current, [device.id]: value }));
                setDeviceTransfers(current => ({ ...current, [device.id]: emptyTransfer }));
              }}>
              <option value="">هدف تخصیص را انتخاب کنید</option>
              {(device.unitType !== "DAE" || device.parentId) && <option value={transferDestination}>تخصیص به مشتری دیگر</option>}
              {allocationPurposes.filter(purpose => device.unitType !== "DAE" || device.parentId || purpose.code === "PREPRODUCTION")
                .map(purpose => <option key={purpose.id} value={purpose.id}>{purpose.name}</option>)}
            </Select>
            {devicePurposes[device.id] === transferDestination && <TransferFields options={options}
              sourceOrderId={order.id} excludeCustomerId={order.customerId} suffix={` برای ${device.identifier}`}
              selection={deviceTransfers[device.id] ?? emptyTransfer}
              onChange={selection => setDeviceTransfers(current => ({ ...current, [device.id]: selection }))}/>}
            </div>
          </li>)}
        </ul>
      </>}
    </section>}
    {handoff && action==="DELIVER" && <div className="max-w-sm"><DatePicker label="تاریخ تحویل به مشتری" value={deliveryDate||currentJalaliDate(new Date())} onChange={setDeliveryDate}/></div>}
    <Field label={handoff?"توضیحات (اختیاری)":"دلیل عملیات"}><Input required={!handoff} minLength={handoff?0:3} value={reason} onChange={e => setReason(e.target.value)}/></Field>
    {action === "CANCEL" && <label className="flex min-h-11 items-center gap-3 text-sm text-danger"><input required type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>{cancellingOrder ? "لغو سفارش و تخصیص دستگاه‌ها را تأیید می‌کنم" : "لغو تولید را تأیید می‌کنم"}</label>}
    <Button disabled={!action || (!handoff && reason.trim().length < 3) || incompleteTransfer || action==="ALLOCATE"&&!purposeId || action === "CANCEL" && !confirmed || cancellingOrder && (incompleteAllocations || hasDeliveredDevice)} type="submit">{cancellingOrder ? "ثبت لغو سفارش" : statusOnly ? "ثبت تغییر وضعیت" : "ثبت عملیات"}</Button></fieldset></form>;
}
export function ProductionDetail({ kind, id }: { kind: "orders" | "units"; id: string }) {
  const [data, setData] = useState<(Order & Unit) | null>(null), [options, setOptions] = useState(emptyOptions), [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false), [tab, setTab] = useState("summary"), [editing,setEditing]=useState(false);

  const [labelSerial,setLabelSerial] = useState("");
  const [ipmi, setIpmi] = useState(""), [internal, setInternal] = useState(""), [notes, setNotes] = useState(""), [files, setFiles] = useState<File[]>([]);
  const [priority, setPriority] = useState("NORMAL"), [dueAt, setDueAt] = useState("");
  const [lookupsReady,setLookupsReady] = useState(false);
  const [lookupError,setLookupError] = useState("");
  const [retry,setRetry] = useState(0);
  const [serialEntry,setSerialEntry]=useState(false);
  const needsLookups = kind === "units" && ["operations","documents","history"].includes(tab);
  useEffect(()=>{
    if (!needsLookups) return;
    let active = true;
    setLookupsReady(false);
    setLookupError("");
    requestJson("/api/production/options?view=detail").then(value=>{
      if(active) { setOptions(value); setLookupsReady(true); }
    }).catch(error=>{ if(active) setLookupError(error.message); });
    return ()=>{active=false;};
  },[needsLookups,id,retry]);
  const load = useCallback(async () => {
    const [row, access] = await Promise.all([
      requestJson(`/api/production/${kind}/${id}` + (kind==="orders" ? "?view=detail" : "")),
      kind==="orders" ? requestJson("/api/production/options?view=detail") : null
    ]);
    setData(row);
    setOptions(previous=>access ?? {...previous,...row.access});
    if (kind === "units") { setLabelSerial(row.labelSerial ?? ""); setIpmi(row.ipmiIp); setInternal(row.internalIp); setNotes(row.notes); } else { setNotes(row.notes); setPriority(row.priority); setDueAt(row.dueAt ? currentJalaliDate(new Date(row.dueAt)) : ""); } }, [kind, id]);
  useEffect(() => { const params = new URLSearchParams(window.location.search); const requested = params.get("tab"); setSerialEntry(params.get("entry")==="serial"); if(requested && ["steps","parts","summary","documents","history","operations"].includes(requested))setTab(requested==="history"?"documents":requested==="operations" && window.location.hash.startsWith("#change-")?"parts":requested); }, []);
  useEffect(()=>{
    if(tab!=="documents")return;
    const refresh=()=>void load().catch(e=>setError(e.message));
    window.addEventListener("focus",refresh);
    window.addEventListener("atlas-inbox-updated",refresh);
    return ()=>{window.removeEventListener("focus",refresh);window.removeEventListener("atlas-inbox-updated",refresh);};
  },[tab,load]);
  useEffect(() => { void load().catch(e => setError((e as Error).message)); }, [load]);
  async function run(path: string, body: unknown, method = "POST") { setBusy(true); setError(""); setNotice(""); try { await requestJson(path, method, body); await load(); setRetry(value=>value+1); setNotice("عملیات ثبت شد و تاریخچه به‌روز شد."); } catch (e) { setError((e as Error).message); throw e; } finally { setBusy(false); } }
  const unit = kind === "units" ? data : null, order = kind === "orders" ? data : null;
  useEffect(()=>{
    if(!data || !options.canManage || !canEditProduction(kind,data.status))return;
    const url=new URL(window.location.href);
    if(url.searchParams.get("edit")!=="1")return;
    url.searchParams.delete("edit");
    window.history.replaceState(window.history.state,"",url.pathname+url.search+url.hash);
    setEditing(true);
  },[data,kind,options.canManage]);
  useEffect(()=>{
    if(editing)document.getElementById("production-editor")?.scrollIntoView({block:"center"});
  },[editing]);
  const model = unit?.productSnapshot;
  const family = model?.family.trim() ?? "";
  const partNumber = model?.partNumber.trim() ?? "";
  const familyPrefix = family.toUpperCase() + "-";
  const modelCode = family && partNumber.toUpperCase().startsWith(familyPrefix)
    ? partNumber.slice(familyPrefix.length).trim()
    : partNumber;
  const modelTitle = family && modelCode && family.toUpperCase() !== modelCode.toUpperCase()
    ? `${family} (${modelCode})`
    : family || modelCode || unit?.identifier;
  const currentOrderId = unit?.currentOrderId === undefined ? unit?.orderId : unit.currentOrderId;
  const orderFile = order?.files?.[0] ?? (unit?.currentOrder ?? unit?.order)?.files?.[0];
  return <section className="min-w-0 space-y-5">{error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-danger">{error}<Button variant="outline" className="mr-3" disabled={busy} onClick={() => void load().then(() => setError("")).catch(e => setError((e as Error).message))}>تازه کردن</Button></p>}{notice && <Toast message={notice}/>}
    {!data ? <LoadingState message="در حال دریافت شناسنامه…"/> : <>
      {order && <header className="panel space-y-4 p-5"><div className="flex items-center justify-between"><h1 dir="rtl" className="break-words text-right text-xl font-bold">سفارش {order.customer?.name ?? order.purpose.name}</h1>{order && options.canManage && !["COMPLETED","CANCELLED"].includes(order.status) && <Button type="button" variant="ghost" aria-label="ویرایش مشخصات سفارش" onClick={()=>setEditing(v=>!v)}><Pencil size={17}/></Button>}</div><div className="grid grid-cols-2 items-start gap-x-6 gap-y-4 border-t border-border pt-4 text-sm sm:grid-cols-4 [&>p]:min-w-0 [&>p]:break-words"><><p><span className="mb-1 block text-xs text-muted-foreground">شناسه سفارش</span><bdi>{order.number}</bdi></p><p><span className="mb-1 block text-xs text-muted-foreground">شماره سفارش تولید</span><bdi>{order.productionNumber || "—"}</bdi></p><p><span className="mb-1 block text-xs text-muted-foreground">مشتری</span>{data.customer?.name ?? "بدون مشتری"}</p><p><span className="mb-1 block text-xs text-muted-foreground">هدف تولید</span>{data.purpose.name}</p></><p><span className="mb-1 block text-xs text-muted-foreground">وضعیت</span><ProductionStatus order status={data.status}/></p><p>{order && <span className="mb-1 block text-xs text-muted-foreground">فرم سفارش</span>}{orderFile ? <a className="inline-flex items-center gap-1.5 text-primary hover:underline" href={`/api/production/files/${orderFile.id}`}><FileText size={15} className="shrink-0"/>{order?"مشاهده فرم سفارش تولید":"دریافت فرم سفارش تولید"}</a> : "فرم سفارش بارگذاری نشده است"}</p></div>{order && !editing && <div className="border-t border-border pt-3"><p className="mb-1 text-xs font-medium text-muted-foreground">توضیحات سفارش</p><p className="whitespace-pre-wrap break-words text-sm leading-6">{data.notes || "—"}</p></div>}{order && options.canManage && editing && <form id="production-editor" className="space-y-3" onSubmit={async e => { e.preventDefault(); try { await run(`/api/production/orders/${id}`, { expectedRevision: order.revision, priority, dueAt, notes, reason: "ویرایش سفارش" }, "PATCH"); setEditing(false); } catch {} }}><fieldset disabled={busy || ["COMPLETED", "CANCELLED"].includes(order.status)} className="m-0 space-y-4 border-0 p-0"><Select label="اولویت سفارش" value={priority} onChange={setPriority}><option value="LOW">کم</option><option value="NORMAL">عادی</option><option value="HIGH">زیاد</option><option value="URGENT">فوری</option></Select><DatePicker label="موعد تحویل سفارش" value={dueAt} onChange={value => setDueAt(value)}/><Field label="توضیحات سفارش"><Input value={notes} onChange={e => setNotes(e.target.value)}/></Field><Button type="submit">ذخیره مشخصات سفارش</Button><Button type="button" variant="ghost" onClick={()=>setEditing(false)}>انصراف</Button></fieldset></form>}{order && options.canManage && !order.files?.length && <form onSubmit={async e => { e.preventDefault(); setBusy(true); setError(""); try { for (const f of files) await sendOrderFile(f, id); await load(); setFiles([]); setNotice("فرم سفارش تولید ثبت شد."); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}><fieldset disabled={busy} className="m-0 space-y-4 border-0 p-0"><FileUpload label="فرم سفارش تولید" files={files} onChange={setFiles} submitAction={<Button type="submit" disabled={!files.length}>{busy ? "در حال ثبت…" : "ثبت فایل"}</Button>}/></fieldset></form>}</header>}
      {unit && <header className="@container/device min-w-0 pt-1">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <h1 dir="ltr" className="break-all text-right text-xl font-bold">{modelTitle}</h1>
              <ProductionStatus status={unit.status}/>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span>شناسه تولید <strong className="font-semibold text-foreground">{unit.identifierSequence ?? "—"}</strong></span>
              <span aria-hidden className="opacity-50">/</span>
              <span className="break-words">{unit.customer?.name ?? unit.purpose.name}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground sm:pt-2">
            {currentOrderId ? <a className="text-primary hover:underline" href={"/orders/"+currentOrderId}>مشاهده سفارش تولید</a> : "بدون سفارش جاری"}
            {orderFile ? <a className="inline-flex items-center gap-1.5 text-primary hover:underline" href={"/api/production/files/"+orderFile.id}><FileText size={15}/>دریافت فرم سفارش تولید</a> : "فرم سفارش بارگذاری نشده است"}
          </div>
        </div>
        <nav aria-label="تب‌های دستگاه" className="atlas-device-tabs mt-5">
        {deviceTabs.map(([key,label,Icon])=><button key={key} type="button"
          aria-pressed={tab===key} aria-current={tab===key?"page":undefined}
          onClick={event=>{
            if(key==="documents" && tab!==key)void load().catch(e=>setError(e.message));
            setTab(key);
            setSerialEntry(false);
            event.currentTarget.scrollIntoView({block:"nearest",inline:"nearest"});
            const params=new URLSearchParams(window.location.search);
            params.delete("entry");params.set("tab",key);
            window.history.replaceState(null,"",listHref(window.location.pathname,params));
          }}>
            <Icon aria-hidden="true" size={17} strokeWidth={1.8}/>
            <span>{label}</span>
          </button>)}
        </nav>
      </header>}
      {order && <><div className="panel p-5"><h2 className="mb-4 text-lg font-bold">دستگاه‌های سفارش</h2><div className="overflow-x-auto"><PaginatedTable className="w-full text-right text-sm" head={<thead><tr>{["شناسه تولید", "شناسه دستگاه", "مدل", "مشتری", "وضعیت", "والد", "جزئیات"].map(h => <th key={h} className="p-3">{h}</th>)}</tr></thead>} rows={order.units.map(u => <tr key={u.id} className="border-t border-border"><td className="p-3 tabular-nums">{u.identifierSequence}</td><td className="p-3"><a className="text-primary underline" dir="ltr" href={`/units/${u.id}`}>{u.identifier}</a></td><td className="p-3">{u.productSnapshot.partNumber}</td><td className="p-3">{u.customer?.name ?? "بدون مشتری"}</td><td className="p-3"><ProductionStatus status={u.status}/></td><td className="p-3">{u.parent ? <><bdi>{u.parent.identifier}</bdi> · شناسه تولید {u.parent.identifierSequence}</> : "—"}</td><td className="p-3"><ProductionActions kind="units" id={u.id} name={u.identifier} status={u.status} canManage={options.canManage} canDelete={!!options.canDelete} returnTo={"/orders/"+order.id}/></td></tr>)} empty={!order.units.length&&<tr><td colSpan={7} className="p-6 text-center text-muted-foreground">این سفارش در حال حاضر دستگاه ندارد.</td></tr>} /></div></div><details className="panel group"><summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 [&::-webkit-details-marker]:hidden"><h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold">تاریخچه سفارش و دستگاه‌ها <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">{persianDigits(order.events?.length ?? 0)} رویداد</span></h2><ChevronDown size={18} aria-hidden className="shrink-0 text-muted-foreground transition-transform group-open:rotate-180"/></summary><div className="border-t border-border px-5 py-4">{order.events?.length ? <Timeline events={order.events} options={options}/> : <p className="text-sm text-muted-foreground">رویدادی ثبت نشده است.</p>}</div></details><ActionForm order={order} options={options} busy={busy} run={run}/></>}
      {unit && tab==="summary" && <div className="panel atlas-unit-summary overflow-hidden">
        <section className="space-y-4 py-5 sm:py-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <h2 className="flex items-center gap-2 text-sm font-semibold"><Server size={16} className="text-brand" aria-hidden/>تولید و محصول</h2>
            {options.canEditSummary && <SummaryEdit key={unit.revision} unit={unit} busy={busy} run={run}/>}
          </div>
          <dl className={summaryGrid}>
            <div><dt>نوع دستگاه</dt><dd><bdi>{unit.unitType}{unit.expansionNumber ? " / E"+unit.expansionNumber : ""}</bdi></dd></div>
            <div><dt>پارت نامبر دستگاه</dt><dd><bdi>{unit.productSnapshot.partNumber || "—"}</bdi></dd></div>
            <div><dt>برند شاسی</dt><dd><bdi>{unit.productSnapshot.chassisBrand || "—"}</bdi></dd></div>
            <div><dt>کنترلر</dt><dd><bdi>{unit.productSnapshot.controllerModel || "—"}</bdi></dd></div>
          </dl>
        </section>
        <section className="space-y-4 py-5 sm:py-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><CalendarDays size={16} className="text-brand" aria-hidden/>تولید و تحویل</h2>
          {unit.status==="DELIVERED" && options.canDeliver && <SummaryEdit key={unit.revision} unit={unit} delivery busy={busy} run={run}/>}
          <dl className={summaryGrid+" atlas-delivery-track"}>
            <div data-done={!!unit.productionStartedAt}><dt>شروع مونتاژ</dt><dd>{unit.productionStartedAt ? jalaliDate(unit.productionStartedAt) : unit.productSnapshot.legacy ? "ثبت نشده" : "شروع نشده"}</dd></div>
            <div data-done={!!unit.completedAt}><dt>اتمام تولید</dt><dd>{unit.completedAt ? jalaliDate(unit.completedAt) : "ثبت نشده"}</dd></div>
            <div data-done={!!unit.deliveredAt || unit.status==="DELIVERED"}><dt>تحویل به مشتری</dt><dd>{unit.deliveredAt ? jalaliDate(unit.deliveredAt) : unit.status==="DELIVERED" ? "تحویل شده (تاریخ ثبت نشده)" : "تحویل نشده"}</dd></div>
            <div data-done={!!unit.returnedAt}><dt>برگشت</dt><dd>{unit.returnedAt ? jalaliDate(unit.returnedAt) : "ثبت نشده"}</dd></div>
          </dl>
        </section>
        <section className="space-y-4 py-5 sm:py-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold"><Network size={16} className="text-brand" aria-hidden/>سریال و تنظیمات شبکه</h2>
            {options.canManage && !editing && !["CANCELLED","DELIVERED"].includes(unit.status) &&
              <button type="button" className="inline-flex items-center gap-1.5 text-primary hover:underline" onClick={()=>setEditing(true)}><Pencil size={14}/>ویرایش</button>}
          </div>
          {!editing || !options.canManage ? <dl className={summaryGrid}>
            <div><dt>سریال دستگاه</dt><dd><bdi>{unit.labelSerial || "—"}</bdi></dd></div>
            <div><dt>IP</dt><dd><bdi>{unit.internalIp || "—"}</bdi></dd></div>
            <div><dt>IPMI</dt><dd><bdi>{unit.ipmiIp || "—"}</bdi></dd></div>
            {unit.unitType==="DAE" && <div><dt>شناسه تولید والد (DPE)</dt><dd>{unit.parent?<a href={"/units/"+unit.parent.id} className="text-primary hover:underline">{persianDigits(unit.parent.identifierSequence)}</a>:"—"}</dd></div>}
            {unit.unitType==="DPE" && <div><dt>دستگاه‌های متصل (DAE)</dt><dd>{unit.expansions?.length ? unit.expansions.map(e=>
              <a key={e.id} className="block text-primary hover:underline" href={"/units/"+e.id}>شناسه تولید <bdi>{persianDigits(e.identifierSequence)}</bdi>{e.expansionNumber!=null && <> · اتصال <bdi>E{e.expansionNumber}</bdi></>}</a>) : "ندارد"}</dd></div>}
            {unit.notes && <div className="col-span-full atlas-unit-notes"><dt>توضیحات دستگاه</dt><dd className="whitespace-pre-wrap">{unit.notes}</dd></div>}
          </dl> : <form id="production-editor" onSubmit={async e => { e.preventDefault(); try { await run(`/api/production/units/${id}`, { expectedRevision: unit.revision, ...(options.canEditLabel && labelSerial !== unit.labelSerial ? { labelSerial } : {}), ipmiIp: ipmi, internalIp: internal, notes, reason: "ویرایش مشخصات دستگاه" }, "PATCH"); setEditing(false); } catch {} }}><fieldset disabled={busy || ["CANCELLED", "DELIVERED"].includes(unit.status)} className="m-0 min-w-0 space-y-4 border-0 p-0"><div className="overflow-x-auto px-1 pb-2"><div className="grid w-full gap-4 items-end md:grid-cols-3"><Field label="سریال دستگاه"><Input dir="ltr" readOnly={!options.canEditLabel} required maxLength={200} value={labelSerial} onChange={event => setLabelSerial(event.target.value)}/></Field><IpAddressInput label="IP" value={internal} onChange={setInternal} legacyIpv6={unit.internalIp.includes(":")}/><IpAddressInput label="IPMI" value={ipmi} onChange={setIpmi} legacyIpv6={unit.ipmiIp.includes(":")}/></div></div><Field label="توضیحات دستگاه"><textarea maxLength={3000} rows={2} className="w-full rounded-lg border border-border bg-card p-2" value={notes} onChange={e => setNotes(e.target.value)}/></Field><Button type="submit">ذخیره مشخصات دستگاه</Button><Button type="button" variant="ghost" onClick={()=>{setLabelSerial(unit.labelSerial??"");setIpmi(unit.ipmiIp);setInternal(unit.internalIp);setNotes(unit.notes);setEditing(false);}}>انصراف</Button></fieldset></form>}
        </section>
      </div>}
      {unit?.productSnapshot.legacy && unit.workflowCycle===1 && tab === "parts" && <ImportedLom dual={isSanGold(unit.productSnapshot)} locations={unit.legacyLocations} rows={unit.bomVersion?.rows ?? []}/>}
      {unit && unit.productSnapshot.legacy && (unit.workflowCycle??0)>1 && tab==="documents" && <details className="panel p-4"><summary className="cursor-pointer">مشاهده فهرست قطعات و سریال‌های قبلی</summary><ImportedLom dual={isSanGold(unit.productSnapshot)} locations={unit.legacyLocations} rows={unit.bomVersion?.rows ?? []}/></details>}
      {unit && (!unit.productSnapshot.legacy || (unit.workflowCycle??0)>1) && tab==="parts" &&
        (serialEntry ? <SerialRegistration unitId={id} onChanged={load}/> : <UnitPartsPanel unitId={id} onChanged={load}/>)}
      {unit && needsLookups && lookupError && <p role="alert" className="text-sm text-danger">{lookupError} <button type="button" className="underline" onClick={()=>setRetry(v=>v+1)}>تلاش دوباره</button></p>}
      {unit && tab==="operations" && !lookupsReady && !lookupError && <p role="status">دریافت وضعیت‌ها و سفارش‌ها…</p>}
      {unit && tab==="operations" && lookupsReady && <ActionForm key={unit.status} unit={unit} options={options} busy={busy} run={run}/>}
      {unit && tab === "steps" && <UnitWorkflowPanel unitId={id} onChanged={load}/>}
      {unit && (tab === "documents" || tab === "history") && <><Disclosure title="فایل‌های دستگاه"><DeviceAttachments id={id}/></Disclosure><UnitWorkflowPanel unitId={id} documentsOnly deviceHistory={(unit.events??[]).map(event=>({event,...describeEvent(event,options)}))}/></>}

    </>}
  </section>;
}
