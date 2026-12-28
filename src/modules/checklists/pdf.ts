import { existsSync } from "node:fs";
import path from "node:path";

import { AppError } from "@/lib/http";
let active = 0;
export async function pdf(html: string) {
  if (active >= 2) throw new AppError("در حال تولید اسناد دیگر هستیم؛ چند لحظه بعد دوباره تلاش کنید.", 503);
  active++;
  try {
    const executablePath = process.env.ATLAS_PDF_BROWSER_EXECUTABLE;
    const channel = process.env.ATLAS_BROWSER_CHANNEL || (process.platform === "win32" && existsSync("C:/Program Files/Google/Chrome/Application/chrome.exe") ? "chrome" : undefined);
    if (!executablePath && !channel && !process.env.PLAYWRIGHT_BROWSERS_PATH) process.env.PLAYWRIGHT_BROWSERS_PATH = path.resolve(".cache/ms-playwright");
    const { chromium } = await import("playwright-core");
    let browser;
    try { browser = await chromium.launch({ headless: true, timeout: 20000, ...(executablePath ? { executablePath } : channel ? { channel } : {}) }); }
    catch { throw new AppError("مرورگر تولید PDF در دسترس نیست؛ Chrome یا مرورگر محلی Playwright را نصب یا مسیر ATLAS_PDF_BROWSER_EXECUTABLE را تنظیم کنید. نسخه چاپی HTML همچنان قابل استفاده است.", 503); }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const render = async () => { const page = await browser.newPage({ javaScriptEnabled: false }); await page.route("**/*", route => route.abort()); await page.setContent(html, { waitUntil: "load", timeout: 20000 }); await page.emulateMedia({ media: "print" }); await page.evaluate(async () => { await document.fonts.load("12px Vazirmatn", "تولید"); await document.fonts.ready; }); return page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true }); };
      return await Promise.race([render(), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new AppError("تولید PDF بیش از حد طول کشید؛ دوباره تلاش کنید یا از نسخه چاپی استفاده کنید.", 503)), 30000); })]);
    } finally { if (timer) clearTimeout(timer); await browser.close(); }
  } finally { active--; }
}
