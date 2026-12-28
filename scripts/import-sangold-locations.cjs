require("dotenv/config");
const Excel=require("exceljs"), path=require("node:path");
const db=new (require("pg").Client)({connectionString:process.env.DATABASE_URL});
const clean=value=>String(value??"").trim().replace(/\s+/g," ").toUpperCase();
async function run(){
  await db.connect();
  const root=path.resolve(process.argv[2]);
  const {rows:units}=await db.query(`SELECT u.id,u."identifierSequence" n,u."productSnapshot"->>'source' src,b.rows
    FROM "ProductionUnit" u JOIN "BomVersion" b ON b.id=u."bomVersionId"
    WHERE u."deletedAt" IS NULL AND u."productSnapshot" @> '{"legacy":true}'
    AND (u."productSnapshot"->>'partNumber' LIKE 'SG%' OR u."productSnapshot"->>'family'='SANGold')`);
  const changes=[],counts={};
  for(const u of units){
    const file=path.resolve(root,u.src);
    if(!file.startsWith(root+path.sep))throw Error("Invalid source");
    const book=new Excel.Workbook();
    await book.xlsx.readFile(file);
    const sheets=book.worksheets.filter(s=>clean(s.getCell("F3").value).includes("محل استفاده")&&clean(s.getCell("E3").value).includes("سریال"));
    if(sheets.length!==1){console.log(u.n,"no unique location sheet");continue}
    const sheet=sheets[0],locations={};
    for(const [i,row] of u.rows.entries()){
      const end=u.rows[i+1]?.sourceRow??sheet.rowCount+1;
      const matches=[];
      for(let j=row.sourceRow;j<end;j++){
        const serial=clean(sheet.getCell("E"+j).value);
        if(!serial || !row.serials.some(s=>clean(s)===serial))continue;
        matches.push({serial,location:clean(sheet.getCell("F"+j).value)});
      }
      if(!row.serials.length)continue;
      if(matches.length!==row.serials.length || matches.some((m,k)=>m.serial!==clean(row.serials[k]))){
        console.log(u.n,row.sourceRow,"serial mismatch");continue;
      }
      locations[row.sourceRow]=matches.map(m=>{
        const node=({SPA:"A",SPB:"B",BOTH:"shared"})[m.location]??"unknown";
        counts[node]=(counts[node]??0)+1;
        return node;
      });
    }
    if(Object.keys(locations).length)changes.push([JSON.stringify(locations),u.id]);
  }
  let updated=0;
  if(process.argv.includes("--apply")){
    await db.query("BEGIN");
    for(const args of changes){
      const res=await db.query(`UPDATE "ProductionUnit" SET "legacyLocations"=$1::jsonb,revision=revision+1,"updatedAt"=now()
        WHERE id=$2 AND "deletedAt" IS NULL AND "legacyLocations" IS DISTINCT FROM $1::jsonb`,args);
      updated+=res.rowCount;
    }
    await db.query("COMMIT");
  }
  console.log({units:units.length,matched:changes.length,counts,updated});
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.end());
