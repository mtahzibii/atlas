// Import the reviewed ID 500–598 archive. Pass its root directory as the first argument.
require("dotenv/config");
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const Excel = require("exceljs");
const { Client } = require("pg");
const root = path.resolve(process.argv[2]);
const db = new Client({connectionString: process.env.DATABASE_URL});
const query = async (sql, args) => (await db.query(sql, args)).rows;
const customerGroups = {
 "مجلس":[500,526,527,528], "شهید رسولی":[505,506,507], "سازمان نقشه برداری کشور":[509,553],
 "شرکت نشان":[512], "سازمان منابع طبیعی":[513], "شرکت پایا":[514], "وزارت دفاع و پشتیبانی نیروهای مسلح":[516,534,535],
 "سازمان صنایع هوایی":[517], "فناوران رایان کهکشان (بهداشت و سلامت)":[518], "شهرداری بوشهر":[519,520,521],
 "آموزش و پرورش خراسان جنوبی":[522], "دانشگاه صنعتی شریف":[523,537,549,551],
 "فناوران رایان کهکشان (برق منطقه‌ای گیلان)":[524], "شهرداری کرج":[525], "شهرداری مشهد":[529],
 "بیمارستان مسلمین":[530], "ودجا":[531], "بیمارستان صاحب الزمان":[532], "میراث فرهنگی یاسوج":[536],
 "سازمان علوم پزشکی قم (اورژانس)":[538,539], "گروه کانکت شریف (شهرداری مشهد)":[544],
 "حوزه علمیه قم":[545,565,566,568,569,571,572,575,585], "راه و شهرسازی خراسان جنوبی":[547],
 "شرکت ملی مناطق نفت خیز جنوب":[548], "سازمان امور مالیاتی بیرجند":[550], "شرکت فراز آسمان شبکه":[554,555,556,557],
 "شرکت ارتباطات زیرساخت":[558], "مرکز ملی فضای مجازی":[560], "بیمارستان مسلمین شیراز":[562],
 "گروه کانکت شریف":[563], "فولاد میانه":[564], "حراست سرم سازی رازی":[570,580,581],
 "رایان اسکات طوس":[573], "اکتشاف و توسعه پاسارگاد":[577], "وزارت کشور":[578], "صدا و سیما":[579],
 "همراه اول (EBCOM)":[587], "توسعه و تعاون":[589], "فناوران رایان کهکشان (خط لوله نفت)":[592]
};
const compact = value => value.toUpperCase().replace(/[^A-Z0-9]/g,"");
async function files(dir) {
 const result=[];
 for(const entry of await fs.readdir(dir,{withFileTypes:true})){
   const file=path.join(dir,entry.name);
   if(entry.isDirectory() && !entry.name.startsWith(".")) result.push(...await files(file));
   if(entry.isFile() && /\.xlsx$/i.test(file) && !entry.name.startsWith("~$")) result.push(file);
 }
 return result.sort();
}
async function main(){
 const groups=new Map();
 for(const entry of await fs.readdir(root,{withFileTypes:true})){
   const id=Number(/^ID-(\d+)(?:-|$)/i.exec(entry.name)?.[1]);
   if(entry.isDirectory() && id>=500 && id<=598)groups.set(id,[...(groups.get(id)||[]),entry.name]);
 }
 if(!groups.has(598))throw Error("Expected archive ID 598");
 await db.connect();
 const products=await query('SELECT id,"partNumber",family FROM "ProductModel"');
 const parts=await query('SELECT id,"partNumber","companyCode" FROM "PartModel"');
 const catalog=new Map();
 for(const part of parts)for(const key of [part.partNumber,part.companyCode].filter(Boolean)){
   const k=key.trim().toUpperCase();
   catalog.set(k,catalog.has(k)&&catalog.get(k)!==part.id?null:part.id);
 }
 await query("BEGIN");
 await query('LOCK TABLE "ArchivedDevice", "UnitIdentifierCounter" IN SHARE ROW EXCLUSIVE MODE');
 const report=[];
 for(const [id,folders] of [...groups].sort(([a],[b])=>b-a)){
   const sheets=[],seen=new Set(),headers=[];
   for(const folder of folders.sort()){
     const base=path.join(root,folder);
     for(const sub of await fs.readdir(base,{withFileTypes:true})){
       if(!sub.isDirectory() || !/^(?:لیست|لسیت|چک لیست)\s+قطعات(?:\s+(?:سامانه|تولید))?$/.test(sub.name.trim()))continue;
       for(const file of await files(path.join(base,sub.name))){
         const bytes=await fs.readFile(file), hash=crypto.createHash("sha256").update(bytes).digest("hex");
         if(seen.has(hash))continue;
         seen.add(hash);
         const book=new Excel.Workbook();
         await book.xlsx.load(bytes);
         for(const sheet of book.worksheets){
           const rows=[];
           sheet.eachRow((row,number)=>{
             const cells={};
             row.eachCell((cell,col)=>{
               if(cell.type===Excel.ValueType.Merge)return;
               const value=cell.text.trim();
               if(value)cells[col]=value;
             });
             if(Object.keys(cells).length)rows.push({number,cells});
           });
           if(!rows.length)continue;
           const head=rows.slice(0,5).flatMap(r=>Object.values(r.cells));
           const ids=head.flatMap(v=>Array.from(v.matchAll(/\bID\s*[-#:]?\s*(\d{3})\b/gi),m=>Number(m[1])));
           const conflict=ids.length>0 && !ids.includes(id);
           const header=rows.find(r=>Object.values(r.cells).some(v=>/نام\s*(کالا|قطعه)|شرح کالا/.test(v)));
           const lom=[];
           if(header && !conflict){
             const column=re=>Object.keys(header.cells).find(k=>re.test(header.cells[k]));
             const cols={name:column(/نام\s*(کالا|قطعه)|شرح کالا/),part:column(/پارت|شماره فنی/),quantity:column(/تعداد/),serial:column(/سریال/),position:column(/ردیف/)};
             for(const r of rows.filter(r=>r.number>header.number)){
               const get=k=>cols[k]?r.cells[cols[k]]??null:null;
               if(!get("name")&&!get("serial")&&!get("part"))continue;
               const part=get("part");
               lom.push({sourceRow:r.number,position:get("position"),name:get("name"),partNumber:part,quantity:get("quantity"),serial:get("serial"),partModelId:part?catalog.get(part.trim().toUpperCase())??null:null});
             }
           }
           if(!conflict)headers.push(...rows.slice(0,4).flatMap(r=>Object.values(r.cells)).filter(x=>/شماره فنی/.test(x)));
           sheets.push({file:path.relative(root,file),sheet:sheet.name,rows,lom,conflictingIds:conflict?ids:[]});
         }
       }
     }
   }
   const title=folders.join(" "), customer=Object.entries(customerGroups).find(([,ids])=>ids.includes(id))?.[0];
   const purpose= /نمایشگاه/.test(title)?"EXHIBITION":/پیش تولید/.test(title)?"PREPRODUCTION":/تست/.test(title)?"INTERNAL_TEST":customer?"CUSTOMER_ORDER":null;
   const models=products.filter(p=>folders.some(f=>compact(f).includes(compact(p.partNumber))));
   const technical=models.length?models:products.filter(p=>headers.some(h=>compact(h).includes(compact(p.partNumber))));
   const model=technical.length===1?technical[0]:null;
   const family=model?.family??(/SAN[- ]?GOLD/i.test(title)?"SANGold":/JBOD|DAE-With-DPE/i.test(title)?"Enclosure":null);
   const cid=customer?(await query('INSERT INTO "Customer"(id,name,"updatedAt") VALUES(gen_random_uuid()::text,$1,now()) ON CONFLICT(name) DO UPDATE SET name=excluded.name RETURNING id',[customer]))[0].id:null;
   const hash=crypto.createHash("sha256").update(JSON.stringify([folders,sheets,customer,purpose,model?.id,family])).digest("hex");
   await query('INSERT INTO "ArchivedDevice" ("productionId","customerId","purposeId","productModelId",family,folders,sheets,"sourceHash") VALUES($1,$2,(SELECT id FROM "ProductionPurpose" WHERE code=$3),$4,$5,$6,$7,$8) ON CONFLICT ("productionId") DO UPDATE SET ("customerId","purposeId","productModelId",family,folders,sheets,"sourceHash")=(excluded."customerId",excluded."purposeId",excluded."productModelId",excluded.family,excluded.folders,excluded.sheets,excluded."sourceHash") WHERE "ArchivedDevice"."sourceHash" <> excluded."sourceHash"',[id,cid,purpose,model?.id??null,family,folders,JSON.stringify(sheets),hash]);
   report.push({id,files:seen.size,sheets:sheets.length});
 }
 const year=Number(new Intl.DateTimeFormat("en-US-u-ca-persian",{year:"numeric",timeZone:"Asia/Tehran"}).format(new Date()).match(/\d+/)[0]);
 await query('INSERT INTO "UnitIdentifierCounter"(year,"lastValue","updatedAt") VALUES($1,$2,now()) ON CONFLICT(year) DO UPDATE SET "lastValue"=greatest("UnitIdentifierCounter"."lastValue",excluded."lastValue"),"updatedAt"=now()',[year,Math.max(...groups.keys())]);
 await query("COMMIT");
 console.log(JSON.stringify({devices:report.length,files:report.reduce((a,r)=>a+r.files,0),sheets:report.reduce((a,r)=>a+r.sheets,0),noWorkbook:report.filter(r=>!r.files).map(r=>r.id)}));
}
main().catch(async e=>{await db.query("ROLLBACK").catch(()=>{});console.error(e.message);process.exitCode=1}).finally(()=>db.end());
