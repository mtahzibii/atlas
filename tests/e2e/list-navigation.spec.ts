import { assemblyFixture } from "./assembly-fixture";
import { pickOption } from "./pick-option";
import { expect, test } from "@playwright/test";

test("login is safe before JavaScript is ready", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const page = await context.newPage();
    await page.goto("/login");
    await expect(page.locator("form")).toHaveAttribute("method", "post");
    await expect(page.getByLabel("رمز عبور", { exact: true })).toBeDisabled();
    await expect(page.locator('form button[type="submit"]')).toBeDisabled();

    await expect(page).toHaveURL(/\/login$/);
  } finally { await context.close(); }
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test("@db device list and login at " + viewport.width + "px", async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/login");
    await page.getByLabel("نام کاربری", { exact: true }).fill(process.env.SEED_ADMIN_USERNAME!);
    await page.getByLabel("رمز عبور", { exact: true }).fill(process.env.SEED_ADMIN_PASSWORD!);
    const login = page.waitForResponse(response => response.url().endsWith("/api/auth/login") && response.request().method() === "POST");
    await page.getByRole("button", { name: "ورود به سامانه", exact: true }).click();
    expect((await login).ok()).toBe(true);
    await expect(page).toHaveURL(/\/$/);

    // Initial navigation and reload are server-rendered, so use the same data as the API.
    await assemblyFixture(page.request,undefined,11);
    const query="SAB-HB";
    await page.goto("/units");
    const rows = page.locator("main tbody tr");
    const filter = page.getByLabel("خانواده محصول", { exact: true });
    const size = page.getByLabel("تعداد در هر صفحه");
    await expect(rows).toHaveCount(10);
    await pickOption(filter,query);
    await page.getByRole("button", { name: "اعمال فیلتر", exact: true }).click();
    await pickOption(size, "5");
    await expect(rows).toHaveCount(5);
    await page.getByRole("button", { name: "صفحه بعد", exact: true }).click();
    const expected=await (await page.request.get("/api/production/units?view=summary&family="+query+"&page=2&pageSize=5")).json();
    expect(expected.items).toHaveLength(5);
    const first=String(expected.items[0].identifierSequence).replace(/\d/g,d=>"۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
    await expect(rows.first().locator("td").first()).toHaveText(first);
    const list = page.url();
    expect(new URL(list).searchParams.get("page")).toBe("2");
    expect(new URL(list).searchParams.get("family")).toBe(query);

    await rows.first().getByRole("link", { name: "مشاهده جزییات" }).click();
    await expect(page.getByRole("link", { name: "بازگشت به نتایج" })).toHaveAttribute("href", "/units?family="+query+"&page=2&pageSize=5");
    await page.getByRole("link", { name: "بازگشت به نتایج" }).click();
    await expect(page).toHaveURL(list);
    await expect(filter).toContainText(query);
    await expect(size).toHaveText("۵");
    await expect(rows.first().locator("td").first()).toHaveText(first);
    await page.reload();
    await expect(rows.first().locator("td").first()).toHaveText(first);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  });
}

