// Read-only reconciliation of the reviewed second edition, including the duplicate chassis code.
require("dotenv/config");
const Excel=require("exceljs");
const {Client}=require("pg");
const db=new Client({connectionString:process.env.DATABASE_URL});
async function verify(){
  const book=new Excel.Workbook();
  await book.xlsx.readFile(process.argv[2]);
  const sheet=book.getWorksheet("Part Numbers 1402");
  if(!sheet || !sheet.getCell("C1").text.includes("Included"))throw Error("Unexpected workbook");
  await db.connect();
  const {rows}=await db.query(`SELECT p."partNumber",p.active,b.rows FROM "ProductModel" p
    JOIN "BomVersion" b ON b."productModelId"=p.id
    WHERE b.version=2 AND b."orderReference"='' AND b."customerId" IS NULL`);
  let lines=0;
  const seen=new Set();
  for(const row of sheet.getRows(3,38)){
    if(row.getCell(3).isMerged)continue;
    let key=row.getCell(1).text.trim();
    if(key==="PE-2U2524B" && /SuperMicro/i.test(row.getCell(3).text))key+="-SUPERMICRO";
    const product=rows.find(p=>p.partNumber===key);
    if(!product || seen.has(key))throw Error("Missing or repeated model "+key);
    seen.add(key);
    const source=row.getCell(3).text.split(",").map(x=>x.trim());
    if(source.length!==product.rows.length)throw Error(key+" row count");
    source.forEach((v,i)=>{
      const r=product.rows[i];
      if(r.notes!==v || Number(v.match(/^(\d+)x/i)?.[1]??1)!==r.quantity)throw Error(key+" mismatch at "+(i+1));
      lines++;
    });
  }
  if(seen.size!==33)throw Error("Unexpected product count");
  console.log({products:seen.size,lines});
}
verify().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.end());
