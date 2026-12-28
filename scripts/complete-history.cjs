const { parse, format, isValid } = require("date-fns-jalali");
const { randomUUID } = require("node:crypto");

function dateFrom(text, label) {
  const normalized = text.replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)%16))
    .replace(/شروع تولید پیش تولید/g,"شروع تولید")
    .replace(/(1[34]\d\d)\.010\./g,"$1.10.")
    .replace(/(\d{2})\s*\/\s*(\d{2})\s*\/\s*(1[34]\d\d)\b/g,(raw,a,b,y)=>
      Number(a)>12 ? [y,b,a].join("/") : Number(b)>12 ? [y,a,b].join("/") : raw);
  const match = normalized.match(new RegExp(label + "\\s*[:：-]?\\s*((?:1[34])?\\d{2})[./-](\\d{1,2})[./-](\\d{1,2})(?!\\d)"));
  if(!match)return null;
  let [,year,month,day]=match;
  if(year.length===2)year=(Number(year)>80?"13":"14")+year;
  const value=[year,month.padStart(2,"0"),day.padStart(2,"0")].join("/");
  const date=parse(value,"yyyy/MM/dd",new Date(2000,0,1));
  if(!isValid(date)||format(date,"yyyy/MM/dd")!==value)return null;
  return new Date(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()));
}
function hardware(rows,source){
  const chassis=rows.find(r=>/chassis|شاسی|شاسي/i.test(r.partName)&&!/برد|backplane|power|ریل|پنل جلویی/i.test(r.partName));
  const name=[chassis?.partName,chassis?.partNumber,...Object.values(source?.rows.find(r=>chassis && r.number===chassis.sourceRow)?.cells||{})].join(" ");
  const chassisBrand=/\bCSE-8|super\s*micro|سوپر\s*میکرو|سوپرمیکرو/i.test(name)?"SuperMicro":/\bRM-?23[78]|chenbro|چنبرو|چن‌برو|چن برو/i.test(name)?"Chenbro":null;
  const controllers=rows.filter(r=>/raid|رید کنترلر|کنترلر رید/i.test(r.partName)&&!/cable|کابل|باتری|battery|cachevault/i.test(r.partName));
  const controllerModel=[...new Set(controllers.map(r=>r.partName.match(/\b(?:S3108L|93\d{2}|95\d{2}|31\d{2}|92\d{2})(?:\s*-\s*\d{1,2})?i?\b/i)?.[0] || r.partNumber).filter(Boolean))].join(" / ");
  return {chassisBrand,controllerModel};
}
module.exports=async function completeHistory(query,report,actor){
 const units=await query('SELECT u.*,b.rows,p.code FROM "ProductionUnit" u JOIN "BomVersion" b ON b.id=u."bomVersionId" JOIN "ProductionPurpose" p ON p.id=u."purposeId" WHERE u."productSnapshot" @> \'{"legacy":true}\' AND u.status=\'WAITING\' AND NOT EXISTS(SELECT 1 FROM "WorkflowRun" r WHERE r."unitId"=u.id)');
 const templates=await query('SELECT * FROM "WorkflowTemplate" ORDER BY version DESC');
 const summary={units:units.length,start:0,end:0,delivery:0,delivered:0,chassis:0,controller:0,conflicts:[]};
 for(const unit of units){
  const snap=unit.productSnapshot;
  const source=report.find(d=>d.id===unit.identifierSequence)?.sheets.find(s=>s.file===snap.source&&s.lom.length&&!s.conflictingIds.length&&s.lom[0]?.serial===unit.rows[0]?.serials?.[0]);
  const header=snap.header.join(" | ");
  const start=dateFrom(header,"(?:تاریخ\\s*)?شروع(?:\\s*(?:تولید|مونتاژ))?");
  let end=dateFrom(header,"(?:تاریخ\\s*)?(?:اتمام|پایان)\\s*تولید");
  if(start&&end&&end<start){summary.conflicts.push(unit.identifierSequence);end=null}
  const delivered=!!unit.customerId&&unit.code==="CUSTOMER_ORDER";
  let delivery=delivered?dateFrom(header,"تاریخ\\s*تحویل(?:\\s*(?:محصول|به مشتری))?"):null;
  if(delivery&&(end||start)&&delivery<(end||start))delivery=null;
  const hw=hardware(unit.rows,source);
  const status=delivered?"DELIVERED":"WAREHOUSE";
  summary.start+=!!start;summary.end+=!!end;summary.delivery+=!!delivery;summary.delivered+=delivered;
  summary.chassis+=!!hw.chassisBrand;summary.controller+=!!hw.controllerModel;
  const template=["MODEL:"+unit.productModelId,"FAMILY:"+snap.family,"DEFAULT"].map(k=>templates.find(t=>t.scopeKey===k)).find(Boolean);
  if(!template?.steps.length)throw Error("Missing workflow template");
  const run=randomUUID();
  await query('INSERT INTO "WorkflowRun"(id,"unitId",cycle,"templateId",reason) VALUES($1,$2,1,$3,$4)',[run,unit.id,template.id,"تکمیل بر اساس سوابق تولید، بدون امضای فردی"]);
  await query('INSERT INTO "WorkflowStep"(id,"runId",key,position,definition,status,attempt,"completionMode",evidence,"endedAt") SELECT gen_random_uuid()::text,$1,d->>\'key\',i-1,d,\'APPROVED\',1,\'HISTORICAL\',\'LOM_IMPORT\',CASE WHEN i=jsonb_array_length($2::jsonb) THEN $3::timestamptz END FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS x(d,i)',[run,JSON.stringify(template.steps),end]);
  await query('UPDATE "ProductionUnit" SET status=$2,"productionStartedAt"=$3,"deliveredAt"=$4,revision=revision+1,"updatedAt"=now() WHERE id=$1',[unit.id,status,start,delivery]);
  await query('INSERT INTO "ProductionEvent"(id,"orderId","unitId",action,reason,"before","after","createdById") VALUES($1,$2,$3,\'HISTORY_IMPORTED\',$4,$5,$6,$7)',[randomUUID(),unit.orderId,unit.id,"ثبت سوابق تولید از اکسل دستگاه",JSON.stringify({status:unit.status}),JSON.stringify({...hw,status,start,end,delivery,source:snap.source}),actor]);
 }
 console.log(summary);
};
module.exports.hardware=hardware;
module.exports.dateFrom=dateFrom;
