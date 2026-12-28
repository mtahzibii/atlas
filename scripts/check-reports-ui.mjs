import {build} from 'esbuild';
import {chromium,devices,expect} from '@playwright/test';
import {mkdir,readdir,readFile} from 'node:fs/promises';
import path from 'node:path';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
const dir=path.resolve('.cache/reports-ui');await mkdir(dir,{recursive:true});
const bundle=path.join(dir,'app.js');
await build({bundle:true,platform:'browser',define:{'process.env':'{"NODE_ENV":"development"}'},format:'iife',jsx:'automatic',outfile:bundle,stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`import {createRoot} from 'react-dom/client';import {ReportsWorkspace} from './src/modules/workflow/reports';
import {SearchParamsContext,PathnameContext} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
const root=createRoot(document.getElementById('root'));
function render(){
  root.render(<PathnameContext.Provider value={location.pathname}>
    <SearchParamsContext.Provider value={new URLSearchParams(location.search)}>
      <ReportsWorkspace/>
    </SearchParamsContext.Provider>
  </PathnameContext.Provider>);
}
const replace=history.replaceState.bind(history);
history.replaceState=(...args)=>{replace(...args);render();};
render();`}});
const css=(await postcss([tailwind()]).process(await readFile('src/app/globals.css','utf8'),{from:'src/app/globals.css'})).css;
const browser=await chromium.launch({channel:process.env.ATLAS_BROWSER_CHANNEL||'chrome',headless:true});
try{for(const [name,device] of [['desktop',devices['Desktop Chrome']],['tablet',devices['iPad (gen 7)']]]){
  const filterHeight = device.hasTouch ? "44px" : "38px";
  const context=await browser.newContext(device),page=await context.newPage();
  page.on('pageerror',error=>console.error(error.message));
  try{await page.route('**/*',async route=>{const url=new URL(route.request().url()),p=url.pathname;
    if(p==='/api/workflow/reports/pdf')return route.fulfill({status:413,json:{error:'محدودیت ظرفیت PDF'}});
    if(p==='/api/workflow/reports')return route.fulfill({json:{generatedAt:'1405',generatedAtIso:'2026-12-15T10:00:00Z',rows:[{section:'تولید',label:'دستگاه ثبت‌شده',value:3},{section:'تولید',label:'دستگاه تکمیل‌شده',value:2}]}});
    if(p==='/api/production/options')return route.fulfill({json:{customers:[],products:[],purposes:[],canManage:true,boms:[],parents:[]}});
    if(p==='/api/production/orders'||p==='/api/production/units'||p==='/api/tested-parts')return route.fulfill({json:{items:[],total:0}});
    if(p==='/api/tested-parts/options')return route.fulfill({json:{categories:[],models:[],users:[],canManage:false}});
    return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div id="root"></div></body></html>`});
  });await page.goto('http://atlas.test');await page.addScriptTag({path:bundle});await expect(page.getByRole('heading',{name:'گزارش‌ها'})).toBeVisible();await expect(page.getByRole('link',{name:'خروجی PDF'})).toBeVisible();await page.getByRole('link',{name:'خروجی PDF'}).click();await expect(page.getByRole('alert')).toContainText('فیلتر دقیق‌تری اعمال کنید');expect(page.url()).toBe('http://atlas.test/');await expect(page.getByText('دستگاه تکمیل‌شده',{exact:true}).first()).toBeVisible();await expect(page.getByRole('button',{name:'چاپ / PDF',exact:true})).toHaveCount(0);const date=await page.getByLabel('از تاریخ',{exact:true}).boundingBox(),apply=await page.getByRole('button',{name:'اعمال بازه',exact:true}).boundingBox();expect(Math.abs(date.height-apply.height)).toBeLessThan(2);expect(Math.abs(date.y-apply.y)).toBeLessThan(2);await page.screenshot({path:path.join(dir,`${name}.png`),fullPage:true});await page.getByRole('button',{name:'سفارش‌ها و مشتریان'}).click();await expect(page.getByRole('heading',{name:'سفارش‌های مشتریان'})).toBeVisible();await expect(page.getByRole('button',{name:'سفارش جدید'})).toHaveCount(0);await expect(page.getByRole('link',{name:'خروجی PDF'})).toHaveAttribute('href',/kind=orders/);await expect(page.locator('.atlas-filter input').first()).toHaveCSS('height',filterHeight);await expect(page.locator('.atlas-filter input').first()).toHaveCSS('font-size','12px');await expect(page.getByRole('table')).toBeVisible();const orderFilter=await page.locator('.atlas-filter').boundingBox(),orderTable=await page.getByRole('table').boundingBox();expect(orderTable.y-(orderFilter.y+orderFilter.height)).toBeGreaterThanOrEqual(24);await page.getByRole('button',{name:'دستگاه‌ها',exact:true}).click();await expect(page.getByRole('link',{name:'خروجی PDF'})).toHaveAttribute('href',/kind=units/);await page.getByRole('button',{name:'قطعات تست‌شده',exact:true}).click();await expect(page.getByRole('link',{name:'خروجی PDF'})).toHaveAttribute('href',/kind=parts/);await expect(page.locator('.atlas-filter input').first()).toHaveCSS('height',filterHeight);await expect(page.getByRole('table')).toBeVisible();const partFilter=await page.locator('.atlas-filter').boundingBox(),partTable=await page.getByRole('table').boundingBox();expect(partTable.y-(partFilter.y+partFilter.height)).toBeGreaterThanOrEqual(24);console.log(name+': reports, filter spacing and export links passed');}finally{await context.close();}
}}finally{await browser.close();}
