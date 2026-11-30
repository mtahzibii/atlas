import ExcelJS from "exceljs";
import { brandReport } from "@/lib/report-header";
import {getDb} from "@/lib/db";
import {requireActor} from "@/modules/auth/service";
import {jalaliInput,jalaliDate} from "@/lib/date";
import {AppError} from "@/lib/http";
import {completed,type StepDefinition} from "./policy";
import {orderStatusNames,orderStatus} from "@/modules/production/policy";

// RPT-01/02: date range by device/order creation and test/install event date; team totals only.
export async function productionReport(params:URLSearchParams){
  await requireActor();const db=getDb();
  const from=params.get("from"),to=params.get("to");
  const start=from?jalaliInput.parse(from):undefined,end=to?jalaliInput.parse(to):undefined;
  if(start&&end&&start>end)throw new AppError("بازه تاریخ معتبر نیست.");
  const range={...(start?{gte:new Date(start.getTime()-12600000)}:{}),...(end?{lt:new Date(end.getTime()+86400000-12600000)}:{})};
  const [units,orders,tested,failedTests,installed]=await db.$transaction([
    db.productionUnit.findMany({where:{createdAt:range},select:{status:true,productionStartedAt:true,productSnapshot:true,order:{select:{dueAt:true}},workflows:{orderBy:{cycle:"desc"},take:1,select:{steps:{select:{key:true,status:true,definition:true,endedAt:true}}}}}}),
    db.productionOrder.findMany({where:{createdAt:range},select:{allocatedUnits:{select:{status:true}}}}),
    db.testedPart.count({where:{testedAt:range}}),db.testedPart.count({where:{testedAt:range,result:{not:"PASS"}}}),db.unitComponent.count({where:{installedAt:range}})
  ]);
  const rows:{section:string;label:string;value:number}[]=[];
  const add=(section:string,label:string,value:number)=>rows.push({section,label,value});
  const produced=units.filter(u=>u.workflows[0]?.steps.some(s=>s.key==="FINAL"&&s.status==="APPROVED")||["WAREHOUSE","DELIVERED"].includes(u.status));
  const producedSet=new Set(produced);
  const days=produced.flatMap(u=>{const end=u.workflows[0]?.steps.find(s=>s.key==="FINAL"&&s.status==="APPROVED")?.endedAt;return end&&u.productionStartedAt?[Math.max(0,(end.getTime()-u.productionStartedAt.getTime())/86400000)]:[];});
  add("تولید","دستگاه ثبت‌شده",units.length);add("تولید","دستگاه تکمیل‌شده",produced.length);add("تولید","میانگین مدت تولید (روز؛ دارای تاریخ پایان)",days.length?Math.round(days.reduce((a,b)=>a+b,0)/days.length*10)/10:0);
  add("تولید","دستگاه باز با موعد گذشته",units.filter(u=>!producedSet.has(u)&&u.status!=="CANCELLED"&&u.order.dueAt&&u.order.dueAt<new Date()).length);
  add("قطعات","قطعات ثبت تست",tested);add("قطعات","نتیجه تست غیرقبول",failedTests);add("قطعات","ثبت نصب قطعه",installed);add("قطعات","درصد تست غیرقبول",tested?Math.round(failedTests/tested*1000)/10:0);
  const groups=new Map<string,number>(),stages=new Map<string,number>(),months=new Map<string,number>();let completedCount=0,failedCount=0,allSteps=0;
  for(const u of units){const model=u.productSnapshot as {family:string;partNumber:string};if(producedSet.has(u)){const key=`${model.family} / ${model.partNumber}`;groups.set(key,(groups.get(key)??0)+1);const finished=u.workflows[0]?.steps.find(s=>s.key==="FINAL")?.endedAt;if(finished){const month=new Intl.DateTimeFormat("fa-IR",{timeZone:"Asia/Tehran",year:"numeric",month:"long"}).format(finished);months.set(month,(months.get(month)??0)+1);}}for(const s of u.workflows[0]?.steps??[]){allSteps++;if(completed(s.status))completedCount++;if(s.status==="FAILED")failedCount++;if(["IN_PROGRESS","PENDING_APPROVAL"].includes(s.status)){const title=(s.definition as unknown as StepDefinition).title;stages.set(title,(stages.get(title)??0)+1);}}}
  add("عملکرد تیم","مراحل تکمیل یا تعیین‌تکلیف شده",completedCount);add("عملکرد تیم","مراحل ناموفق فعلی",failedCount);add("عملکرد تیم","درصد مراحل ناموفق فعلی",allSteps?Math.round(failedCount/allSteps*1000)/10:0);
  for(const [label,value] of groups)add("مدل تولیدشده",label,value);for(const [label,value] of months)add("ماه تکمیل",label,value);for(const [label,value] of stages)add("مرحله در جریان",label,value);const orderCounts=new Map<string,number>();for(const o of orders){const status=orderStatus(o.allocatedUnits.map(u=>u.status));orderCounts.set(status,(orderCounts.get(status)??0)+1);}for(const [status,count] of orderCounts)add("وضعیت سفارش",orderStatusNames[status]??status,count);
  return {from:from??"",to:to??"",generatedAt:jalaliDate(new Date()),rows};
}
export async function exportReport(params:URLSearchParams){const report=await productionReport(params),book=new ExcelJS.Workbook(),sheet=book.addWorksheet("گزارش تولید",{views:[{rightToLeft:true,state:"frozen",ySplit:1}]});sheet.addRow(["بخش","شاخص","مقدار"]);for(const r of report.rows)sheet.addRow([r.section,r.label,r.value]);sheet.getRow(1).font={bold:true};sheet.columns=[{width:25},{width:65},{width:20}];brandReport(sheet);return new Response(new Uint8Array(await book.xlsx.writeBuffer()),{headers:{"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":"attachment; filename=production-report.xlsx","Cache-Control":"private, no-store"}});}
