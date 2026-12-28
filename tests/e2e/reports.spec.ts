import {pickOption} from "./pick-option";
import {expect,test} from "@playwright/test";
import {assemblyFixture,login,post} from "./assembly-fixture";
import {currentJalaliDate} from "../../src/modules/tested-parts/policy";
import ExcelJS from "exceljs";

test("@db RPT-01/03: aggregate report filters, Excel, PDF and report navigation",async({page})=>{
  // This scenario renders four separate PDFs and validates all four Excel downloads.
  test.setTimeout(240000);
  await login(page.request);
  // Each run uses a unique fixture; the isolated database may contain previous runs.
  const fixture=await assemblyFixture(page.request);
  const serial=`REPORT-${fixture.tag}`;
  await post(page.request,"/api/tested-parts/batches",{partModelId:fixture.part.id,testedAt:currentJalaliDate(),parts:[{serial,result:"PASS"}]});
  const response=await page.request.get("/api/workflow/reports");expect(response.status()).toBe(200);const data=await response.json();expect(data.rows).toEqual(expect.arrayContaining([expect.objectContaining({label:"دستگاه ثبت‌شده"})]));
  const excel=await page.request.get("/api/workflow/reports/export");expect(excel.status()).toBe(200);const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(await excel.body() as unknown as Parameters<typeof workbook.xlsx.load>[0]);expect(workbook.worksheets[0].rowCount).toBe(data.rows.length+4);
  const pdf=await page.request.get("/api/workflow/reports/pdf");expect(pdf.status()).toBe(200);expect((await pdf.body()).subarray(0,5).toString()).toBe("%PDF-");
  for (const [path, kind] of [["/orders", "orders"], ["/units", "units"], ["/tested-parts", "parts"]]) {
    await page.goto(path);
    const query=kind==="units"?"SAB-HB":kind==="parts"?serial:fixture.units[0].identifier;
    const searchLabel = kind === "parts" ? "جستجوی سریال، مدل یا گروه"
      : kind === "orders" ? "شماره سفارش یا شناسه دستگاه" : "خانواده محصول";
    const control=page.getByLabel(searchLabel, { exact: true });
    if(kind==="units") {
      await pickOption(control,query);
      await page.getByLabel("شناسه تولید",{exact:true}).fill(String(fixture.units[0].identifierSequence));
    } else await control.fill(query);
    await page.getByRole("button",{name:"اعمال فیلتر",exact:true}).click();
    const pdfLink = page.getByRole("link", {name:"خروجی PDF", exact:true});
    await expect(pdfLink).toBeVisible();
    await expect(pdfLink).toHaveAttribute("href",new RegExp(`${kind==="units"?"family":"q"}=${encodeURIComponent(query)}`));
    const excelLink = await page.getByRole("link", { name: "خروجی Excel", exact: true }).getAttribute("href");
    const excelDownload = await page.request.get(excelLink!);
    expect(excelDownload.status()).toBe(200);
    const filteredWorkbook = new ExcelJS.Workbook();
    await filteredWorkbook.xlsx.load(await excelDownload.body() as unknown as Parameters<typeof filteredWorkbook.xlsx.load>[0]);
    expect(filteredWorkbook.worksheets[0].getCell("A3").text).toContain(query);
    if(kind==="units"){
      expect(filteredWorkbook.worksheets[0].rowCount).toBe(5);
      expect(filteredWorkbook.worksheets[0].getCell("A5").text).toBe(String(fixture.units[0].identifierSequence));
      await expect(pdfLink).toHaveAttribute("href",new RegExp("productionId="+fixture.units[0].identifierSequence+"(&|$)"));
    }
    const href = await pdfLink.getAttribute("href");
    expect(new URL(href!, "http://localhost").searchParams.get("kind")).toBe(kind);
    const download = await page.request.get(href!);
    expect(download.status()).toBe(200);
    expect((await download.body()).subarray(0,5).toString()).toBe("%PDF-");
  }
  await page.goto("/reports");await expect(page.getByRole("heading",{name:"گزارش‌ها",exact:true})).toBeVisible();await expect(page.getByRole("link",{name:"خروجی Excel",exact:true})).toBeVisible();await expect(page.getByRole("link",{name:"خروجی PDF",exact:true})).toBeVisible();
  await expect(page.getByRole("button", {name:"چاپ / PDF", exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:"سفارش‌های تولید",exact:true}).click();await expect(page.getByRole("heading",{name:"سفارش‌های تولید",exact:true})).toBeVisible();await page.getByRole("button",{name:"قطعات تست‌شده",exact:true}).click();await expect(page.getByRole("link",{name:"خروجی PDF",exact:true})).toBeVisible();
});
