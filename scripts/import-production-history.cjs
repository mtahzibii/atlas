// Import the reviewed ID 001–598 archive. Pass its root directory as the first argument.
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
// Reviewed legacy books. Stream only the named workbook, never extract archive paths to disk.
const packed = {
  387:[387,"SAB 387 HB 24 Caddy.xlsx","فرم خام لیست قطعات"],
  386:[386,"SAB ALL FLASH 386.xlsx","QC"],
  370:[370,"ID-370-R&D2-PBHA150-1398-04-19.xlsx","370"],
  367:[367,"SAB HB 367 DPE.xlsx","SAB HB 367 DPE"],
  366:[366,"SAB 366 HB Sharif University 07_99.02.01.xlsx","ID 366"],
  365:[365,"364-365-JT1 v2.xlsx","365"],
  364:[365,"364-365-JT1 v2.xlsx","364"]
};
async function main(){
 const groups=new Map();
 for(const entry of await fs.readdir(root,{withFileTypes:true})){
   const id=entry.name==="ID-36P-صنایع کامپیوتری2" ? 369 : Number(/^ID-(\d+)(?:-|$)/i.exec(entry.name)?.[1]);
   if(entry.isDirectory() && id>=1 && id<=598)groups.set(id,[...(groups.get(id)||[]),entry.name]);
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

 const report=[];
 for(const [id,folders] of [...groups].sort(([a],[b])=>b-a)){
   const sheets=[],seen=new Set(),headers=[];
   if(process.argv.includes("--packed-only") && !packed[id])continue;
   for(const folder of folders.sort()){
     const base=path.join(root,folder);
     for(const sub of [...await fs.readdir(base,{withFileTypes:true}),{name:"لیست قطعات",isDirectory:()=>true,direct:true}]){
       if(!sub.isDirectory() || sub.name!=='0-LOM' && !/^(?:لیست|لسیت|چک لیست)\s+قطعات(?:\s+(?:سامانه|تولید))?$/.test(sub.name.trim()))continue;
       const entries=sub.direct?(await fs.readdir(base)).filter(f=>/\.xlsx$/i.test(f)&&!f.startsWith("~")).map(f=>path.join(base,f)):await files(path.join(base,sub.name));
       let archive;
       if(!sub.direct && packed[id] && sub.name==="لیست قطعات سامانه"){
         const [owner]=packed[id],folder=groups.get(owner)?.[0];
         if(folder){
           const dir=path.join(root,folder,sub.name);
           const matches=(await fs.readdir(dir)).filter(n=>/\.rar$/i.test(n));
           if(matches.length===1){archive=path.join(dir,matches[0]);entries.push(archive)}
         }
       }
       for(const file of entries){
         const bytes=file===archive?require("node:child_process").execFileSync(process.env.UNRAR_PATH||"C:/Program Files/WinRAR/UnRAR.exe",["p","-inul","-p-",file,packed[id][1]],{maxBuffer:24*1024*1024}):await fs.readFile(file), hash=crypto.createHash("sha256").update(bytes).digest("hex");
         if(seen.has(hash))continue;
         seen.add(hash);
         const book=new Excel.Workbook();
         try{await book.xlsx.load(bytes)}catch{console.log("error",id);continue}
         for(const sheet of book.worksheets){
           if(file===archive&&sheet.name!==packed[id][2])continue;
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
           if(id===439 && sheet.name==="Component" && rows[2]?.cells[3]?.includes("PBHA150")) rows.splice(3,0,{number:3.5,cells:{1:"ردیف",2:"نام کالا",3:"پارت نامبر",4:"تعداد",5:"شماره سریال"}});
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
           sheets.push({file:path.relative(root,file)+(file===archive?"!"+packed[id][1]:""),sheet:sheet.name,rows,lom,conflictingIds:conflict?ids:[]});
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
   report.push({id,folders,customer,purpose,sheets,headers});
 }
 await query("BEGIN");
 await transfer(report);await query(process.argv.includes("--apply")?"COMMIT":"ROLLBACK");
}
const {randomUUID}=crypto;
const older={
 "قوه قضائیه جمهوری اسلامی ایران":[398],"شرکت فناپ":[397,396],"گم الکترونیک":[395],
 "سرم سازی رازی":[394],"مرکز آموزشی و درمانی شهدای تبریز":[392],"وزارت بهداشت":[388],
 "برق خراسان جنوبی":[382],"کافه بازار":[367,377,363,358,355,354,121],"شرکت ملی مناطق نفت خیز جنوب":[376],
 "معادن و فلزات":[373],"بیمه مرکزی":[372],"نفت و گاز پارس":[371],"وزارت ارتباطات":[362],
 "صدا و سیما":[360,357],"صنایع کامپیوتر":[338],"دانشگاه مرکزی تبریز به سفارش رمیس":[319],
  "مجلس":[499,498,457,456,455,454,440,439,426,409,408,407,406],
  "حوزه علمیه قم":[494],"بیمارستان امام رضا چالوس":[492],"امور مالیاتی خراسان جنوبی":[491],
  "شرکت نشان":[490,489],"پشتیبانی تصمیم مدیران":[488,487,486,485,466,465],
  "شرکت رهسو (شهرداری شهریار)":[484],"شهرداری کرمانشاه":[483],"دانشگاه شهید چمران":[482],
  "سازمان تنظیم مقررات و ارتباطات رادیویی":[480],"بنیاد شهید و امور مستضعفان":[479,478,477],
  "سامانه کشور رومانی":[476],"روزنامه شهرآرا":[471],"بیمارستان علوم پزشکی":[468],
  "دانشگاه علوم پزشکی بیرجند":[463,462],"دانشگاه صنعتی شریف":[461,460,427,399,379,359,366],
  "بیمه سلامت":[458,405],"فولاد میانه":[452,337],"سازمان نقشه برداری کشور":[451,450,449,448,446,429],
  "مرکز ملی فضای مجازی":[447],"بیمه ایران":[445,375],"دانشگاه علوم پزشکی تبریز":[444,374],
  "بانک صنعت و معدن":[443],"بیمارستان فارابی":[442],"شرکت توانا":[441],
  "آموزش و پرورش آذربایجان شرقی":[438],"برق منطقه‌ای آذربایجان":[434,433],
  "علوم پزشکی قم":[431,432],"برق منطقه‌ای گیلان":[430],"شهرداری مشهد":[414,413,412,411,410],
  "همراه اول":[380,400,402,403],"بیرجند":[404]
};
const extra={"VRA7700":["VR-A7700","SAB-VR"],"VRA7900":["VR-A7900","SAB-VR"],"VRA8700":["VR-A8700","SAB-VR"],"PDTA050":["PDT-A050","SAB-DT"],"SGPA300":["SGP-A300","SANGold"]};
const skip=[],ok=[];
const placeholders=/^(?:[*.\s-]+|ندارد\.?|N\/A)$/i;
function clean(v){return v && !placeholders.test(v)?v.trim():""}
function extract(sheet,parts,other){
 const result=[];
 for(const line of sheet.lom){
   const name=clean(line.name),partNumber=clean(line.partNumber),serial=clean(line.serial);
   if(!name&&!partNumber&&!serial)continue;
   const last=result.at(-1);
   if(!name&&!partNumber){
     if(last && serial)last.serials.push(serial);
     continue;
   }
   const part=parts.find(p=>p.id===line.partModelId);
   const cat=part??other;
   const amount=Number(line.quantity?.replace(/[۰-۹]/g,x=>String(x.charCodeAt(0)-1776)));
   const known=Number.isInteger(amount)&&amount>0&&amount<=10000;
   result.push({categoryId:cat.categoryId,categoryName:cat.categoryName,requiresTest:cat.requiresTest,serialPolicy:cat.serialPolicy,
     partModelId:part?.id??null,partNumber,partName:name,quantity:known?amount:0,optional:!known,variable:!part,
     alternativeIds:[],alternatives:[],notes:"",serials:serial?[serial]:[],sourceRow:line.sourceRow});
 }
 for(const row of result)row.notes=[row.partName,row.partNumber,...row.serials].filter(Boolean).join(" · ").slice(0,3000);
 return result;
}
async function transfer(report){
 await query('LOCK TABLE "ProductionUnit","ProductionOrder","BomVersion","UnitIdentifierCounter" IN SHARE ROW EXCLUSIVE MODE');
 const actor=(await query("SELECT id FROM \"User\" WHERE username='admin'"))[0].id;
 const products=await query('SELECT * FROM "ProductModel"');
 const models=new Map(products.filter(p=>!p.partNumber.includes("SUPERMICRO")).map(p=>[compact(p.partNumber),p]));
 for(const [code,[partNumber,family]] of Object.entries(extra))if(!models.has(code))models.set(code,{partNumber,family,unitType:"DPE"});
 const parts=await query('SELECT p.id,c.id "categoryId",c.name "categoryName",c."serialPolicy",c."requiresTest" FROM "PartModel" p JOIN "PartCategory" c ON p."categoryId"=c.id');
 const other=parts.find(p=>p.categoryName==="سایر قطعات");
 const parents={380:400,377:358,121:355,407:406,409:408,448:446,449:446,450:429,451:429,455:454,457:456,463:462,506:505};
 const pairs=[];
 for(const d of report){
   const {id}=d;
   const reject=reason=>skip.push([id,reason]);
   if([391,361,369,368].includes(id)){reject("تعارض شناسه یا مدل");continue}
   const candidates=[];
   for(const sheet of d.sheets){
     if(!sheet.lom.length||sheet.conflictingIds.length)continue;
     const head=sheet.rows.filter(r=>r.number<sheet.lom[0].sourceRow).slice(0,4).flatMap(r=>Object.values(r.cells));
     if(id<400){
       // A workbook may cover a paired enclosure and its DPE. Match the reviewed sheet and serial.
       if(/مرجوعی/.test(head.join(" ")))continue;
       if(id===377 && !sheet.sheet.includes("جی باد") || id===358 && sheet.sheet.includes("جی باد"))continue;
       const technical=head.map(v=>compact(v.replace(/^[^A-Za-z]*/, ""))).filter(Boolean);
       const matches=technical.flatMap(code=>[...models.keys()].filter(k=>code.startsWith(k)).map(key=>({key,code,sheet,head})));
       const exact=matches.find(m=>m.code.endsWith(String(id))&&m.code!==m.key);
       if(exact)candidates.push(exact);
       else if(matches.length)candidates.push(...matches);
       continue;
     }
     for(const value of head){
       const code=compact(value.replace(/S\/N\s*Parsa/i,""));
       if(id===431 && code.endsWith("436"))continue;
       const key=code.startsWith("DTB050")?"PDTB050":[...models.keys()].find(k=>code.startsWith(k));
       if(key)candidates.push({key,code,sheet,head});
     }
   }
   if(!candidates.length){reject(d.sheets.some(s=>s.conflictingIds.length)?"مغایرت شناسه":d.sheets.length?"مدل یا LOM نامشخص":"بدون فایل");continue}
   if(new Set(candidates.map(c=>c.key)).size>1){reject("چند مدل");continue}
   if(id<400)candidates.sort((a,b)=>b.sheet.lom.length-a.sheet.lom.length);
   const {key,code,sheet,head}=candidates[0];
   const p=models.get(key);
   const rows=extract(sheet,parts,other);
   if(!rows.length){reject("لیست خالی");continue}
   const customer=d.customer??Object.keys(older).find(n=>older[n].includes(id));
   const purpose=customer?"CUSTOMER_ORDER":d.purpose??([364,365,370,386,387,356,389,383,470,469,428,420,419,425,424,423].includes(id)?"INTERNAL_USE":null);
   if(!purpose){reject("هدف نامشخص");continue}
   if(p.unitType==="DAE" && purpose!=="PREPRODUCTION" && !parents[id]){reject("والد نامشخص");continue}
   const orderNo="LEGACY-"+id;
   const existing=await query('SELECT o.number FROM "ProductionUnit" u JOIN "ProductionOrder" o ON o.id=u."orderId" WHERE u."identifierSequence"=$1',[id]);
   if(existing.length){if(existing[0].number!==orderNo)throw Error("ID collision "+id);continue}
   if(!p.id){
     p.id=randomUUID();
     await query('INSERT INTO "ProductModel"(id,"partNumber",name,family,"unitType",active,"updatedAt") VALUES($1,$2,$2,$3,$4,false,now())',[p.id,p.partNumber,p.family,p.unitType]);
   }
   const customerId=customer?(await query('INSERT INTO "Customer"(id,name,"updatedAt") VALUES($1,$2,now()) ON CONFLICT(name) DO UPDATE SET name=excluded.name RETURNING id',[randomUUID(),customer]))[0].id:null;
   const purposeId=(await query('SELECT id FROM "ProductionPurpose" WHERE code=$1',[purpose]))[0].id;
   const bom=randomUUID(),order=randomUUID(),line=randomUUID(),unit=randomUUID();
   const snapshot={legacy:true,partNumber:p.partNumber,family:p.family,unitType:p.unitType,name:p.name??p.partNumber,chassisBrand:p.chassisBrand??"",controllerModel:p.controllerModel??"",source:sheet.file,header:head};
   const year=Number(head.join(" ").match(/\b1[34]\d\d(?=[./-])/)?.[0]??d.folders[0].match(/\b1[34]\d\d\b/)?.[0]??([371,376].includes(id)?1399:1405));
   const serial=code===key || (id<400 && !code.endsWith(String(id)))?null:code;
   const identifier=serial??("ID-"+id);
   const version=(await query('select coalesce(max(version),0)+1 n from "BomVersion" where "productModelId"=$1',[p.id]))[0].n;
   const hash=crypto.createHash("sha256").update(JSON.stringify(rows)).digest("hex");
   await query('INSERT INTO "BomVersion"(id,"productModelId",version,"customerId","orderReference",reason,rows,"contentHash","createdById") VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[bom,p.id,version,customerId,orderNo,"ورود لیست قطعات از اکسل دستگاه "+id,JSON.stringify(rows),hash,actor]);
   await query('INSERT INTO "ProductionOrder"(id,number,"customerId","purposeId",notes,"createdById","updatedAt") VALUES($1,$2,$3,$4,$5,$6,now())',[order,orderNo,customerId,purposeId,"ورود سوابق دستگاه "+id,actor]);
   await query('INSERT INTO "ProductionOrderLine"(id,"orderId",position,"productModelId","bomVersionId",quantity) VALUES($1,$2,1,$3,$4,1)',[line,order,p.id,bom]);
   await query('INSERT INTO "ProductionUnit"(id,identifier,"identifierYear","identifierSequence","customerSerial","orderId","currentOrderId","orderLineId",ordinal,"productModelId","bomVersionId","productSnapshot","unitType","purposeId","customerId","createdById","updatedAt",notes) VALUES($1,$2,$3,$4,$5,$6,$6,$7,1,$8,$9,$10,$11,$12,$13,$14,now(),$15)',[unit,identifier,year,id,serial,order,line,p.id,bom,snapshot,p.unitType,purposeId,customerId,actor,head.join(" · ").replace(/ · ردیف · (کد کالا · )?نام کالا · (شرکت سازنده · )?(پارت [^·]+ · )*تعداد · شماره سریال( · محل استفاده)?( · (تو ?ضیحات|ملاحظات))?( · نسخه [^·]+)?/,"")]);
   if(parents[id])pairs.push([unit,parents[id]]);
   ok.push([id,p.partNumber,rows.length]);
 }
 for(const [child,sequence] of pairs.reverse()){
   const [parent]=await query('UPDATE "ProductionUnit" SET "expansionCounter"="expansionCounter"+1 WHERE "identifierSequence"=$1 AND "unitType"=\'DPE\' RETURNING id,"expansionCounter"',[sequence]);
   if(!parent)throw Error("Missing DPE "+sequence);
   await query('UPDATE "ProductionUnit" SET "parentId"=$1,"expansionNumber"=$2 WHERE id=$3',[parent.id,parent.expansionCounter,child]);
 }
 await require("./complete-history.cjs")(query,report,actor);
 await query('SET CONSTRAINTS ALL IMMEDIATE');
 await query('INSERT INTO "UnitIdentifierCounter"(year,"lastValue","updatedAt") VALUES(1405,598,now()) ON CONFLICT(year) DO UPDATE SET "lastValue"=greatest("UnitIdentifierCounter"."lastValue",598)');
 await fs.writeFile(process.argv.includes("--packed-only")?".cache/history-packed.json":".cache/history-batch-result.json",JSON.stringify({ok,skip}));
 console.log("import",ok.length,"skip",JSON.stringify(skip));
}

main().catch(async e=>{await db.query("ROLLBACK").catch(()=>{});console.error(e.stack,e.detail);process.exitCode=1}).finally(()=>db.end());
