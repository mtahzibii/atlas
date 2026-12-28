import {build} from 'esbuild';
import {chromium,devices,expect} from '@playwright/test';
import {mkdir,readdir,readFile} from 'node:fs/promises';
import path from 'node:path';

const dir=path.resolve('.cache/serial-registration-ui');
await mkdir(dir,{recursive:true});
const bundle=path.join(dir,'app.js');
await build({bundle:true,platform:'browser',define:{'process.env':'{"NODE_ENV":"development"}'},format:'iife',jsx:'automatic',outfile:bundle,stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`import {createRoot} from 'react-dom/client';import {Button} from './src/components/ui/button';import {SerialRegistration} from './src/modules/assembly/serial-registration';createRoot(document.getElementById('root')).render(<><Button>ثبت</Button><Button asChild variant="outline"><a href="#">خروجی Excel</a></Button><SerialRegistration unitId="unit"/></>);`}});
const cssDir='.next-e2e-'+(process.env.ATLAS_E2E_PORT||'3103')+'/static/css';
const css=await readFile('.next/dev/static/css/app/layout.css','utf8').catch(async()=>(await Promise.all((await readdir(cssDir)).filter(n=>n.endsWith('.css')).map(n=>readFile(path.join(cssDir,n),'utf8')))).join('\n'));
const browser=await chromium.launch({headless:true,channel:process.env.ATLAS_BROWSER_CHANNEL||'chrome'});
try{for(const [name,device] of [['desktop',devices['Desktop Chrome']],['tablet',devices['iPad (gen 7)']]]){
  const context=await browser.newContext(device),page=await context.newPage();
  const row={key:'r',categoryId:'c',categoryName:'RAM',partModelId:'m',partNumber:'RAM-X',quantity:2,variable:false,optional:false,alternativeIds:[],alternatives:[],serialPolicy:'REQUIRED',requiresTest:false};
  const parts={unit:{id:'unit',status:'IN_PRODUCTION',revision:1},plan:{version:0,rows:[row]},components:[],changes:[],models:[{id:'m',categoryId:'c',partNumber:'RAM-X',active:true}],canManage:true};
  const stage={key:'PARTS',status:'NOT_STARTED',definition:{key:'PARTS',executorRoles:['ADMIN'],dependencies:['ORDER']}};
  const flow={runs:[{steps:[{key:'ORDER',status:'APPROVED'},stage]}],canExecute:true,actorId:'admin',roleCodes:['ADMIN']};
  let saved=0, corrected=0;
  await page.route('**/*',async route=>{const p=new URL(route.request().url()).pathname;
    if(p==='/api/assembly/units/unit'){await new Promise(resolve=>setTimeout(resolve,400));return route.fulfill({json:parts});}
    if(p==='/api/workflow/units/unit')return route.fulfill({json:flow});
    if(p.endsWith('/check'))return route.fulfill({json:{matches:route.request().postDataJSON().entries.map(e=>({
      level:'OK',message:'معتبر',testedPartId:e.serial==='RAM-001'?'test-1':null
    }))}});
    if(p.endsWith('/install')){
      const data=route.request().postDataJSON();
      expect(data.completeStage).toBe(true);
      expect(data.entries.map(e=>e.serial)).toEqual(['RAM-001','RAM-002']);
      saved++;
      stage.status='APPROVED';
      parts.components=data.entries.map((e,i)=>({
        ...e,id:'component-'+i,snapshot:{partNumber:'RAM-X'},testVerified:i===0,
        physicalPart:{serial:e.serial,testedPart:i===0?{id:'test-1',result:'PASS'}:null}
      }));
      return route.fulfill({json:{id:'unit'}});
    }
    if(p==='/api/assembly/components/component-1'){const data=route.request().postDataJSON();expect(data.action).toBe('CORRECT');expect(data.serial).toBe('RAM-003');expect(data.partModelId).toBe('m');parts.components[1].physicalPart.serial=data.serial;corrected++;return route.fulfill({json:{id:'unit'}});}
    return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div id="root"></div></body></html>`});
  });
  try{await page.goto('http://atlas.test');await page.addScriptTag({path:bundle});
    await expect(page.getByRole('status')).toContainText('در حال دریافت قطعات دستگاه');const submit=page.getByRole('button',{name:'ثبت قطعات',exact:true});
    await expect(submit).toBeDisabled();await expect(page.getByRole('table')).toHaveCount(1);await expect(page.getByText('RAM-X',{exact:true})).toHaveCount(2);await expect(page.getByText('RAM-1',{exact:true})).toBeVisible();await expect(page.getByText('RAM-2',{exact:true})).toBeVisible();
    const inputs=page.getByRole('textbox');await inputs.nth(0).fill('RAM-001');await inputs.nth(1).fill('RAM-001');await expect(submit).toBeDisabled();
    await inputs.nth(1).fill('RAM-002');await expect(submit).toBeEnabled();
    const rows=page.locator('tbody tr');
    async function checkTestStatus(){
      await expect(page.getByRole('columnheader',{name:'وضعیت تست قطعه'})).toBeVisible();
      await expect(rows.nth(0).getByText('تست شده',{exact:true})).toBeVisible();
      await expect(rows.nth(1).getByText('تست نشده',{exact:true})).toBeVisible();
    }
    await checkTestStatus();
    const sizing=await page.locator('[data-ui-button]').evaluateAll(elements=>elements.map(el=>[getComputedStyle(el).fontSize,getComputedStyle(el).height]));expect(sizing[0][0]).toBe('13px');expect(sizing[1]).toEqual(sizing[0]);
    await submit.click();await expect(page.getByRole('status')).toContainText('قطعات ثبت شدند.');await expect(page.getByText('مرحله ثبت قطعات تکمیل شده است.',{exact:true})).toBeVisible();await expect(page.getByRole('table')).toHaveCount(1);await expect(page.getByText('RAM-002',{exact:true})).toBeVisible();expect(saved).toBe(1);
    await checkTestStatus();
    await page.getByRole('button',{name:'ویرایش سریال RAM-002',exact:true}).click();await page.getByRole('textbox',{name:'سریال اصلاح‌شده',exact:true}).fill('RAM-003');await page.getByRole('button',{name:'ذخیره سریال اصلاح‌شده',exact:true}).click();await expect(page.getByText('RAM-003',{exact:true})).toBeVisible();expect(corrected).toBe(1);await expect(page.getByRole('status')).toHaveCount(0,{timeout:6500});
    await checkTestStatus();
    await page.reload();
    await page.addScriptTag({path:bundle});
    await expect(page.getByText('RAM-003',{exact:true})).toBeVisible();
    await checkTestStatus();
    parts.components[1].physicalPart.testedPart={id:'test-2',result:'PASS'};
    await page.reload();
    await page.addScriptTag({path:bundle});
    await expect(rows.nth(1).getByText('تست شده',{exact:true})).toBeVisible();
    console.log(name+': serial validation, installation, correction, reload and late test registration passed');
  }finally{await context.close();}
}}finally{await browser.close();}
