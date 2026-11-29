import {expect,test} from "@playwright/test";
import {login} from "./assembly-fixture";
import ExcelJS from "exceljs";

test("@db RPT-01/03: aggregate report filters, Excel, PDF and report navigation",async({page})=>{
  await login(page.request);
  const response=await page.request.get("/api/workflow/reports");expect(response.status()).toBe(200);const data=await response.json();expect(data.rows).toEqual(expect.arrayContaining([expect.objectContaining({label:"دستگاه ثبت‌شده"})]));
  const excel=await page.request.get("/api/workflow/reports/export");expect(excel.status()).toBe(200);const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(await excel.body() as unknown as Parameters<typeof workbook.xlsx.load>[0]);expect(workbook.worksheets[0].rowCount).toBe(data.rows.length+1);
  const pdf=await page.request.get("/api/workflow/reports/pdf");expect(pdf.status()).toBe(200);expect((await pdf.body()).subarray(0,5).toString()).toBe("%PDF-");
  for (const [path, kind] of [["/orders", "orders"], ["/units", "units"], ["/tested-parts", "parts"]]) {
    await page.goto(path);
    const pdfLink = page.getByRole("link", {name:"خروجی PDF", exact:true});
    await expect(pdfLink).toBeVisible();
    const href = await pdfLink.getAttribute("href");
    expect(new URL(href!, "http://localhost").searchParams.get("kind")).toBe(kind);
    const download = await page.request.get(href!);
    expect(download.status()).toBe(200);
    expect((await download.body()).subarray(0,5).toString()).toBe("%PDF-");
  }
  await page.goto("/reports");await expect(page.getByRole("heading",{name:"گزارش‌ها",exact:true})).toBeVisible();await expect(page.getByRole("link",{name:"خروجی Excel",exact:true})).toBeVisible();await expect(page.getByRole("link",{name:"خروجی PDF",exact:true})).toBeVisible();
  await expect(page.getByRole("button", {name:"چاپ / PDF", exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:"سفارش‌ها و مشتریان",exact:true}).click();await expect(page.getByRole("heading",{name:"سفارش‌های مشتریان",exact:true})).toBeVisible();await page.getByRole("button",{name:"قطعات تست‌شده",exact:true}).click();await expect(page.getByRole("link",{name:"خروجی PDF",exact:true})).toBeVisible();
});
