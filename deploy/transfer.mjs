import 'dotenv/config';
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {verifyStorage} from './storage-check.mjs';
const [mode,folder,storage='storage']=process.argv.slice(2);
assert(folder && ['prepare','export','restore','verify'].includes(mode));
const file=path.join(folder,'atlas.json.gz'), archive=path.resolve(folder,'storage.tar.gz');
const sha=x=>createHash('sha256').update(x).digest('hex');
const name=s=>{assert(/^[a-zA-Z_][a-zA-Z_0-9]*$/.test(s));return '"'+s+'"'};
const c=new pg.Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:10000});
const rows=async(sql,params)=>(await c.query(sql,params)).rows;
const images='hpds-atlas:1.4.0-production.1';
function files(root){
 const out={};
 for(const item of fs.readdirSync(root,{recursive:true}).sort()){
   const p=path.join(root,item),st=fs.lstatSync(p);assert(!st.isSymbolicLink());
   if(st.isDirectory())continue;
   assert(st.isFile());out[item.replaceAll('\\','/')]=sha(fs.readFileSync(p));
 }
 return out;
}
async function data(t){
 return (await rows('SELECT coalesce(json_agg(r ORDER BY row_to_json(r)::text COLLATE "C"),\'[]\')::text AS body FROM public.'+name(t)+' r'))[0].body;
}
await c.connect();
async function main(){
try{
 await c.query(mode==='export'?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');
 await c.query("SET LOCAL TIME ZONE 'UTC';SET LOCAL DateStyle='ISO, YMD';SET LOCAL bytea_output='hex'");
 if(mode==='prepare'){
   assert.equal((await rows("SELECT 1 FROM pg_tables WHERE schemaname='public' LIMIT 1")).length,0,'New empty database required');
   await c.query('CREATE SCHEMA atlas_transfer; CREATE TABLE atlas_transfer.fresh (id int); INSERT INTO atlas_transfer.fresh VALUES (1)');
   await c.query('COMMIT');
   return;
 }
 const tables=(await rows("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations' ORDER BY tablename COLLATE \"C\"")).map(r=>r.tablename);
 const migrations=(await rows('SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name')).map(r=>r.migration_name);
 assert.equal(migrations.length,26);
 const seq=(await rows("SELECT sequencename FROM pg_sequences WHERE schemaname='public'")).map(r=>r.sequencename);
 assert.deepEqual(seq,['atlas_customer_code_seq']);
 const state=async()=> (await rows('SELECT last_value::text,is_called FROM public.atlas_customer_code_seq'))[0];
 if(mode==='export'){
   assert(!fs.existsSync(folder),'Use a new folder');
   fs.mkdirSync(folder,{recursive:true,mode:0o700});
   const snapshot={format:1,at:new Date().toISOString(),migrations,tables,records:{},files:files(storage)};
   await verifyStorage(c,storage);
   for(const t of tables)snapshot.records[t]=await data(t);
   snapshot.counter=await state();
   fs.writeFileSync(file,gzipSync(JSON.stringify(snapshot)),{mode:0o600});
   execFileSync('tar',['-czf',archive,'-C',storage,'.']);
   assert.deepEqual(files(storage),snapshot.files,'Storage changed during export');
   fs.writeFileSync(path.join(folder,'image.txt'),images+'\n');
   fs.writeFileSync(path.join(folder,'SHA256SUMS'),['atlas.json.gz','storage.tar.gz','image.txt'].map(f=>sha(fs.readFileSync(path.join(folder,f)))+'  '+f+'\n').join(''));
   console.log(snapshot.at, tables.length,'tables',Object.keys(snapshot.files).length,'files');
 }else{
   const snap=JSON.parse(gunzipSync(fs.readFileSync(file)).toString());
   assert.equal(snap.format,1);assert.deepEqual(snap.tables,tables);assert.deepEqual(snap.migrations,migrations);
   assert.deepEqual(files(storage),snap.files,'Storage does not match');
   if(mode==='restore'){
     assert.equal((await rows('SELECT id FROM atlas_transfer.fresh'))[0].id,1);
     for(const t of ['User','ProductionOrder','ProductionUnit','Customer','TestedPart'])assert.equal((await rows('SELECT 1 FROM public.'+name(t)+' LIMIT 1')).length,0,'Target in use');
     await c.query("SET LOCAL session_replication_role='replica'");
     await c.query('TRUNCATE '+tables.map(t=>'public.'+name(t)).join(','));
     await c.query('DROP TABLE atlas_transfer.fresh; DROP SCHEMA atlas_transfer');
     for(const t of tables){
       const quoted='public.'+name(t);
       await c.query('INSERT INTO '+quoted+' SELECT * FROM json_populate_recordset(NULL::'+quoted+',$1::json)',[snap.records[t]]);
     }
     await c.query("SET LOCAL session_replication_role='origin'");
   }
   for(const t of tables){
     const result=await data(t);
     assert.equal(sha(result),sha(snap.records[t]),'Restore mismatch: '+t);
     if(['User','Customer','ProductionOrder','ProductionUnit','TestedPart'].includes(t))console.log(t,JSON.parse(result).length);
   }
   await verifyStorage(c,storage);
   if(mode==='restore')await c.query("SELECT setval('public.atlas_customer_code_seq',$1,$2)",[snap.counter.last_value,snap.counter.is_called]);
   assert.deepEqual(await state(),snap.counter);
   console.log('Verified all application rows, sequence and files');
 }
 await c.query('COMMIT');
}finally{await c.end()}
}
await main()
