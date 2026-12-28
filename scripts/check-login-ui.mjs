import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';

const dir = path.resolve('.cache/login-ui');
await mkdir(dir, { recursive: true });
const bundle = path.join(dir, 'login.js');
await build({ bundle: true, platform: 'browser', format: 'iife', jsx: 'automatic', outfile: bundle,
  define: { 'process.env.NODE_ENV': '"development"' },
  stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `import {createRoot} from 'react-dom/client';import Login from './src/app/login/page';Login().then(view=>createRoot(document.getElementById('root')).render(view));` },
  plugins: [{ name: 'login-view-stubs', setup(b) {
    b.onResolve({ filter: /^(@\/modules\/auth\/service|next\/navigation|next\/image)$/ }, args => ({ path: args.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, args => ({ loader: 'jsx', resolveDir: process.cwd(), contents: args.path === 'next/image' ? 'export default function Image({priority,unoptimized,...props}) { return <img {...props}/> }' : args.path === 'next/navigation' ? 'export function redirect(){throw new Error("unexpected redirect")}' : 'export async function currentActor(){return null}' }));
  }}]
});
const css = (await postcss([tailwind()]).process(await readFile('src/app/globals.css','utf8'), { from: 'src/app/globals.css' })).css;
const logo = await readFile('public/brand/hpds-logo.jpg');
const browser = await chromium.launch({ channel: process.env.ATLAS_BROWSER_CHANNEL || 'chrome', headless: true });
try {
  for (const [name, viewport] of [['desktop',{width:1440,height:900}],['mobile',{width:390,height:844}]]) {
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    await page.route('**/*', route => route.request().url().endsWith('/brand/hpds-logo.jpg') ? route.fulfill({contentType:'image/jpeg',body:logo}) : route.fulfill({contentType:'text/html; charset=utf-8',body:`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body><div id="root"></div></body></html>`}));
    await page.goto('http://atlas.test/login'); await page.addScriptTag({path:bundle});
    const form = page.getByRole('region',{name:'ورود به فضای کاری'}), brand = page.getByRole('region',{name:'HPDS ATLAS — سامانه مدیریت فرآیند تولید'});
    await expect(form).toBeVisible(); await expect(brand).toBeVisible(); await expect(brand.getByText('HPDS ATLAS',{exact:true})).toBeVisible(); await expect(brand.getByText('سامانه مدیریت فرآیند تولید',{exact:true})).toBeVisible(); await expect(brand.getByText('شرکت پردازش و ذخیره سازی سریع داده (HPDS)',{exact:true})).toBeVisible();
    await expect(brand.locator('.login-brand-orbit').first()).toHaveCSS('animation-name','none');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await expect(brand.locator('.login-brand-letter')).toHaveCSS('animation-duration','1.8s');
    await expect(brand.locator('.login-brand-orbit').first()).toHaveCSS('animation-iteration-count','infinite');
    await expect(brand.locator('.login-brand-orbit-reverse')).toHaveCSS('animation-direction','reverse');
    for(const marker of await brand.locator('.login-brand-orbit > span').all()) {
      const start = await marker.boundingBox();
      await expect.poll(async () => {
        const current = await marker.boundingBox();
        return Math.hypot(current.x - start.x, current.y - start.y);
      }).toBeGreaterThan(5);
    }
    await expect(brand.locator('.login-brand-glow')).toHaveCSS('animation-iteration-count','infinite');
    await page.emulateMedia({reducedMotion:'reduce'});
    await expect(page.getByRole('button',{name:'ورود به سامانه'})).toBeVisible();
    const a=await form.boundingBox(),b=await brand.boundingBox();
    if (name === 'desktop') { expect(a.x).toBeGreaterThan(b.x); expect(Math.abs(a.y-b.y)).toBeLessThan(1); } else { expect(b.y).toBeGreaterThanOrEqual(a.y+a.height); }
    const footer=page.getByRole('contentinfo');
    await expect(footer).toContainText('© ۱۴۰۵ شرکت پردازش و ذخیره‌سازی سریع داده. تمامی حقوق محفوظ است.');
    await expect(footer).toHaveCSS('text-align', 'center');
    const footerBox=await footer.boundingBox();
    const bottom = Math.max(viewport.height, await page.evaluate(() => document.documentElement.scrollHeight));
    if (name === 'desktop') {
      expect(Math.abs(footerBox.x-a.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(footerBox.width-a.width)).toBeLessThanOrEqual(1);
      expect(footerBox.y).toBeGreaterThanOrEqual(a.y+a.height-1);
      expect(b.x).toBe(0);
      expect(Math.abs(b.y+b.height-bottom)).toBeLessThanOrEqual(1);
    } else {
      expect(footerBox.y).toBeGreaterThanOrEqual(b.y+b.height-1);
    }
    expect(Math.abs(footerBox.y+footerBox.height-bottom)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const passwordBox=await page.getByLabel('رمز عبور',{exact:true}).boundingBox(), eyeBox=await page.getByRole('button',{name:'نمایش رمز'}).boundingBox(); expect(eyeBox.x).toBeGreaterThan(passwordBox.x+passwordBox.width/2); expect(eyeBox.x+eyeBox.width).toBeLessThanOrEqual(passwordBox.x+passwordBox.width); await page.getByLabel('رمز عبور',{exact:true}).fill('test'); await page.getByRole('button',{name:'نمایش رمز'}).click(); await expect(page.getByLabel('رمز عبور',{exact:true})).toHaveAttribute('type','text');
    await page.getByLabel('رمز عبور',{exact:true}).clear(); await page.getByRole('button',{name:'پنهان کردن رمز'}).click();
    await page.screenshot({ path:path.join(dir,`${name}.png`), fullPage:true });
    console.log(`${name}: login layout and form controls passed`); await page.close();
  }
} finally { await browser.close(); }
