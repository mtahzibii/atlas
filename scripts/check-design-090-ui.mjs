import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
import {mkdir,readFile} from 'node:fs/promises';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
import path from 'node:path';
const dir=path.resolve('.cache/design-090-ui');await mkdir(dir,{recursive:true});
const bundle=path.join(dir,'app.js');
await build({bundle:true,platform:'browser',format:'iife',jsx:'automatic',outfile:bundle,define:{'process.env.NODE_ENV':'"development"'},stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`import {createRoot} from 'react-dom/client';import {menuPaths} from './src/modules/auth/workspace-menu';import {permissionKeys} from './src/modules/auth/policy';import {WorkspaceShell} from './src/components/workspace-shell';import {WorkflowDashboard} from './src/modules/workflow/dashboard';import {SearchSelect} from './src/components/search-select';
import {useState} from 'react';
function Controls(){
  const [value,setValue]=useState("a");
  return <SearchSelect label="مدل" value={value} onChange={setValue} options={[
    {value:"a",label:"RAM 32GB"},{value:"b",label:"RAM 64GB",disabled:true},{value:"c",label:"SSD 256GB"}
  ]}/>;
}
createRoot(document.getElementById('root')).render(<WorkspaceShell permissions={permissionKeys} visibleMenus={menuPaths} date="۱۴۰۵/۰۹/۰۸" user={{displayName:'کارشناس تولید',username:'demo'}}>{location.pathname==='/controls'?<Controls/>:<WorkflowDashboard/>}</WorkspaceShell>);`},plugins:[{name:'next-stub',setup(b){b.onResolve({filter:/^next\/(link|navigation|image)$/},a=>({path:a.path,namespace:'stub'}));b.onLoad({filter:/.*/,namespace:'stub'},a=>({resolveDir:process.cwd(),loader:'jsx',contents:a.path==='next/link'?'export default function Link(props){return <a {...props}/>}':a.path==='next/image'?'export default function Image({priority,unoptimized,...props}){return <img {...props}/>}':'export const useSearchParams=()=>new URLSearchParams(location.search);export const usePathname=()=>location.pathname;export const useRouter=()=>({push:()=>{},back:()=>{}})'}));}}]});
const css=(await postcss([tailwind()]).process(await readFile('src/app/globals.css','utf8'),{from:'src/app/globals.css'})).css;
const logo=await readFile('public/brand/hpds-logo.jpg');const browser=await chromium.launch({channel:process.env.ATLAS_BROWSER_CHANNEL||'chrome',headless:true});
try{for(const [name,viewport] of [['desktop',{width:1440,height:900}],['tablet',{width:820,height:1180}],['mobile',{width:390,height:844}]]){
  const page=await browser.newPage({viewport,reducedMotion:'reduce'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async r=>{const p=new URL(r.request().url()).pathname;if(p.endsWith('.woff2'))return r.fulfill({path:path.join('node_modules/@fontsource-variable/vazirmatn/files',path.basename(p)),contentType:'font/woff2'});if(p==='/brand/hpds-logo.jpg')return r.fulfill({contentType:'image/jpeg',body:logo});if(p==='/api/workflow/dashboard')return r.fulfill({json:{purposeStats:[],productionOrderCount:5,testedPartCount:4,pendingApproval:1,warehouse:3,producedDevices:12,customerCount:8,inProduction:5,totalDevices:20,modelStats:[{family:'SAB-HB',registered:12,produced:8},{family:'SAB-DT',registered:8,produced:4}],recentDevices:[{id:'d',identifier:'HB-001',family:'SAB-HB',customer:'مشتری نمونه',model:'PBH-A150',completedAt:'2026-11-28T09:00:00Z'}],recentParts:[{id:'p',serial:'SN-1001',result:'PASS',testedAt:'2026-11-28T09:00:00Z',partModel:{partNumber:'RAM-01',name:'RAM'}}]}});if(p==='/api/workflow/notifications')return r.fulfill({json:[]});if(p==='/brand/san-fabric.svg')return r.fulfill({path:'public/brand/san-fabric.svg',contentType:'image/svg+xml'});if(p.startsWith('/api/'))return r.fulfill({json:{}});return r.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><html lang="fa" dir="rtl"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div id="root"></div></body></html>`});});
  let release;
  const waiting=new Promise(resolve=>{release=resolve;});
  await page.route('**/api/workflow/dashboard',async route=>{await waiting;await route.fallback();});
  await page.goto('http://atlas.test/');
  await page.addScriptTag({path:bundle});
  const loader=page.locator('[role=status]').filter({hasText:"در حال دریافت آمار"});
  await expect(loader).toBeVisible();
  await expect(loader.locator('.atlas-drive-light')).toHaveCount(3);
  await expect(loader.locator('.atlas-drive-light').first()).toHaveCSS("animation-name","none");
  await expect(page.locator("body")).toHaveCSS("background-image",/san-fabric/);
  await page.screenshot({path:path.join(dir,name+'-loading.png')});
  release();
  await expect(loader).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'داشبورد',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'آمار تولید به تفکیک نوع محصول'})).toBeVisible();await expect(page.getByRole('link',{name:'HB-001'})).toBeVisible();
  await expect(page.getByRole("meter",{name:"SAB-HB ثبت‌شده",exact:true})).toHaveCount(0);await expect(page.getByRole("meter",{name:"SAB-HB · تولیدشده",exact:true})).toHaveAttribute("aria-valuenow","8");await expect(page.getByText("اطلاعات و مستندات",{exact:true})).toHaveCount(0);await expect(page.getByText("فضای کاری تولید",{exact:true})).toHaveCount(0);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.evaluate(()=>document.fonts.ready);
  await expect(page.locator('.atlas-recent')).toHaveCount(2);
  expect(await page.locator('.atlas-recent .overflow-x-auto').evaluateAll(nodes=>nodes.every(el=>el.scrollWidth<=el.clientWidth))).toBe(true);
  await page.screenshot({path:path.join(dir,`${name}.png`),fullPage:true});
  if(name==='desktop'){const sidebar=page.getByRole('complementary',{name:'ناوبری اصلی'});const wide=(await sidebar.boundingBox()).width;await page.getByRole('button',{name:'جمع کردن سایدبار'}).click();expect((await sidebar.boundingBox()).width).toBeLessThan(wide);await expect(sidebar.getByRole('link',{name:'دستگاه‌ها',exact:true})).toBeVisible();await page.getByRole('button',{name:'باز کردن سایدبار'}).click();expect((await sidebar.boundingBox()).width).toBe(wide);}
  else{await page.getByRole('button',{name:'باز کردن منو'}).click();await expect(page.getByRole('complementary',{name:'ناوبری اصلی'}).getByRole('link',{name:'دستگاه‌ها',exact:true})).toBeInViewport();await page.getByRole('button',{name:'بستن منو'}).click();}
  await page.goto('http://atlas.test/controls');
  await page.addScriptTag({path:bundle});
  const trigger=page.getByRole('combobox',{name:'مدل'});
  await trigger.press('ArrowDown');
  const search=page.getByRole('searchbox',{name:'جستجو در مدل'});
  await expect(search).toBeFocused();
  await search.press('ArrowDown');
  await search.press('Enter');
  await expect(trigger).toHaveText('SSD 256GB');
  await trigger.click();
  await search.fill('32 RAM');
  await expect(page.getByRole('option')).toHaveCount(1);
  await search.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText('SSD 256GB');
  expect(errors).toEqual([]);console.log(`${name}: RTL layout, dashboard data and navigation passed`);await page.close();
}}finally{await browser.close();}
