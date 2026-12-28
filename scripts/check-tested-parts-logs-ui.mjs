import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';

const dir=path.resolve('.cache/tested-parts-logs-ui'); await mkdir(dir,{recursive:true});
const bundle=path.join(dir,'app.js');
await build({bundle:true,platform:'browser',format:'iife',jsx:'automatic',outfile:bundle,define:{'process.env.NODE_ENV':'"development"'},stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`import {createRoot} from 'react-dom/client';import {BatchForm} from './src/modules/tested-parts/batch-form';const options={categories:[{id:'cpu',name:'CPU',active:true,serialPolicy:'REQUIRED'}],models:[{id:'cpu1',categoryId:'cpu',name:'Xeon',partNumber:'CPU-01',active:true}],users:[],canManage:true,canStatus:true};createRoot(document.getElementById('root')).render(<BatchForm options={options} onCancel={()=>{}} onSaved={b=>{window.saved=b}}/>);`}});
const css=(await postcss([tailwind()]).process(await readFile('src/app/globals.css','utf8'),{from:'src/app/globals.css'})).css;
const browser=await chromium.launch({channel:process.env.ATLAS_BROWSER_CHANNEL||'chrome',headless:true});
try {
  const page=await browser.newPage({viewport:{width:1280,height:900}}); const uploads=[];
  await page.route('**/*',async route=>{
    const request=route.request(),p=new URL(request.url()).pathname;
    if(p.endsWith('/serials/check'))return route.fulfill({json:{matches:[]}});
    if(p==='/api/tested-parts/batches') { const body=request.postDataJSON();expect(body.parts.map(p=>p.serial)).toEqual(['SERIAL-1','SERIAL-2']);return route.fulfill({json:{id:'batch',code:'TST-1',parts:body.parts.map((p,i)=>({id:`part-${i+1}`,serial:p.serial}))}}); }
    if(p.endsWith('/files')) {uploads.push({path:p,name:decodeURIComponent(request.headers()['x-file-name']),content:request.postDataBuffer().toString()});return route.fulfill({json:{id:'file'}});}
    return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><html lang="fa" dir="rtl"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div id="root"></div></body></html>`});
  });
  await page.goto('http://atlas.test');await page.addScriptTag({path:bundle});
  for (const [label,id] of [['قطعه','cpu'],['مدل قطعه','cpu1']]){
    await page.getByRole('combobox',{name:label,exact:true}).click();
    await page.locator('[role="option"][data-value="'+id+'"]').click();
  }
  await page.getByLabel('تعداد قطعات',{exact:true}).fill('2');
  await expect(page.getByText(/پس از هر اسکن Enter/)).toHaveCount(0);
  await page.getByLabel('سریال ردیف 1',{exact:true}).fill('SERIAL-1');await page.getByLabel('سریال ردیف 2',{exact:true}).fill('SERIAL-2');
  const first=page.getByLabel('لاگ ردیف 1',{exact:true}),second=page.getByLabel('لاگ ردیف 2',{exact:true});for(const n of [1,2])await expect(page.getByRole('button',{name:new RegExp('برای لاگ ردیف '+n)})).toBeVisible();await expect(first).toHaveAttribute('type','file');await expect(second).toHaveAttribute('type','file');
  await second.setInputFiles({name:'second.log',mimeType:'text/plain',buffer:Buffer.from('test log')});await page.screenshot({path:path.join(dir,'desktop.png'),fullPage:true});
  await page.getByRole('button',{name:'ثبت نهایی گروه',exact:true}).click();await expect.poll(()=>page.evaluate(()=>window.saved?.id)).toBe('batch');
  expect(uploads).toEqual([{path:'/api/tested-parts/parts/part-2/files',name:'second.log',content:'test log'}]);
  console.log('Individual optional log field and correct serial upload passed');
} finally {await browser.close();}
