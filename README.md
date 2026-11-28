# HPDS Atlas

M8 با نسخه 0.8.0: کتابخانه اسناد، نسخه فایل، راهنمای مشترک مدل‌ها، پیش‌نمایش و جستجوی واقعی سربرگ و فیلترهای پیشرفته اضافه شده‌اند. راهنمای اجرا در [docs/M8-STATUS.md](docs/M8-STATUS.md) و قرارداد API در [docs/M8-API.md](docs/M8-API.md) است.

M7: چک‌لیست‌های الکترونیکی مرحله‌ای، مدیریت قالب و مراجع نسخه‌دار، امضاهای مستقل و خروجی A4/PDF آماده شده‌اند. راهنمای اجرا و محدودیت‌های اعتبارسنجی در [docs/M7-STATUS.md](docs/M7-STATUS.md) و قرارداد API در [docs/M7-API.md](docs/M7-API.md) است.

تست E2E به‌صورت پیش‌فرض روی build تولید اجرا می‌شود تا کامپایل زنده حین تست رخ ندهد؛ ساخت و راه‌اندازی سرور خودکار است. جزئیات در [docs/E2E-RUNTIME.md](docs/E2E-RUNTIME.md) آمده است.

سامانه مدیریت فرآیند تولید HPDS. مرجع: `docs/requirements.md`؛ طراحی: `docs/UI-DESIGN.md`؛ فرض‌ها: `docs/ASSUMPTIONS.md`.

## وضعیت

M6 «گردش مراحل تولید» برای ارزیابی آماده است: مراحل مستقل هر دستگاه، اجرا و تأیید توسط دو فرد متفاوت، پیش‌نیازها، تلاش مجدد و اسناد خصوصی، قالب‌های نسخه‌دار و تحویل خودکار به انبار. داشبورد اکنون صف کار و آمار واقعی دارد. راهنمای migration و تست در [docs/M6-STATUS.md](docs/M6-STATUS.md) و API در [docs/M6-API.md](docs/M6-API.md) است.

M5 «نصب و تعویض قطعات» برای ارزیابی آماده است: دریافت قطعات از LOM دستگاه، اسکن سریال، کنترل نصب تکراری، درخواست تغییر با تأیید مدیر و ردیابی تاریخچه سریال. راهنمای اجرا، محدودیت اسکن دوربین و وضعیت تست‌ها در [docs/M5-STATUS.md](docs/M5-STATUS.md) و قرارداد API در [docs/M5-API.md](docs/M5-API.md) است.

M3 «قطعات تست‌شده» با مجوز کاربر پیاده‌سازی شده است: ثبت گروهی و اسکن، نتیجه تست، فایل‌های گروهی/تکی، سوابق وضعیت و سریال، فیلتر و Excel. مسیر: http://localhost:3000/tested-parts. راهنما و migration: `docs/M3-STATUS.md`. M2 هنوز اصلاحات اعلام‌نشده دارد و تأیید نهایی نشده است؛ ادامه M3 به‌معنی بسته‌شدن اصلاحات M2 نیست.

M1 با گزارش موفق ۱۲ تست E2E توسط کاربر تأیید شد. M2 شامل کاتالوگ، نسخه‌بندی BOM، مشتریان و پیش‌نمایش/ورود Excel آماده بررسی است. راهنمای اجرای migration و ارزیابی: `docs/M2-STATUS.md`. مسیر جدید: http://localhost:3000/catalog. لوگوی اصلی HPDS در ورود و نوار کناری قرار دارد.

M0 با commit شماره 04aa939 ثبت شده است؛ M1 با موفقیت ۱۲ تست E2E تأیید شد و M2 برای ارزیابی آماده است. فونت Vazirmatn محلی است و CDN ندارد.

وضعیت و راهنمای M2 در docs/M2-STATUS.md و API در docs/M2-API.md است. تست‌های TypeScript، واحد و build اجرا می‌شوند؛ تست کامل DB از نشست عامل به علت ECONNREFUSED قابل اجرا نیست و باید با PostgreSQL محلی بررسی شود. commit هر مرحله توسط کاربر انجام می‌شود. رمز نمونه ثابت در کد وجود ندارد؛ نام ادمین و رمز اولیه از env محلی خوانده می‌شوند.

## نصب و اجرا در PowerShell

اصلاحات فرم سفارش و ورود پیش از M5 در [docs/M4-REFINEMENTS.md](docs/M4-REFINEMENTS.md) مستند است. `npm run db:seed` مدل‌ها و ردیف‌های مشخص لیست قطعات دو اکسل مرجع را بدون حدس‌زدن داده ناقص وارد می‌کند. گزارش منابع و موارد نیازمند تکمیل مدیر در [docs/CATALOG-SOURCE-REVIEW.md](docs/CATALOG-SOURCE-REVIEW.md) است. M5 در این نسخه پیاده‌سازی شده و پذیرش دیتابیس به اجرای تست محلی وابسته است.

اصلاح مسیر «هدف تولید ← نوع محصول ← مدل ← جدول LOM»، فرم ساده ثبت قطعه و migration نوع WipeClone در [docs/M4-FORM-FLOW.md](docs/M4-FORM-FLOW.md) آمده است.

پیش‌نمایش کامل سفارش، جدول بازوبسته‌شونده LOM و انتخاب لاگ تجمیعی در [docs/M4-ORDER-REVIEW.md](docs/M4-ORDER-REVIEW.md) مستند شده‌اند.

```powershell
cd E:\Atlas\Atlas_codebase
npm install
# Windows with installed Chrome: no browser download is required for tests.
# Linux or a machine without Chrome:
# npm run browsers:install
docker compose up -d postgres
docker compose ps
npm run db:generate
npm run db:deploy
npm run setup:local
npm run db:seed
npm run db:check
npm run demo:credentials
npm run dev -- --port 3000
```

آدرس ثابت ارزیابی کاربر: http://localhost:3000 — برای تعیین صریح پورت: `npm run dev -- --port 3000`. این ترمینال باید هنگام ارزیابی باز بماند. تست‌های خودکار از پورت جداگانه 3100 استفاده می‌کنند.

فایل `.env` محلی با رمز تصادفی ساخته شده و در Git نادیده گرفته می‌شود. اگر موجود نبود، `.env.example` را به `.env` کپی کنید و هر دو placeholder رمز را با رمز یکسان تصادفی جایگزین کنید. رمز در DATABASE_URL باید URL-encode شود؛ رمز تولیدشده اولیه فقط حروف و اعداد دارد. فایل env یا رمز را ارسال یا commit نکنید. PostgreSQL مستقیم لازم نیست.

setup:local فقط برای محیط محلی، رمزهای تصادفی اولیه را در صورت نبود مقدار به .env اضافه می‌کند. demo:credentials رمز اولیه ادمین و کاربران نمونه را در ترمینال خودتان نشان می‌دهد؛ خروجی آن را ارسال یا commit نکنید. اگر رمز از پنل تغییر کرده باشد، seed آن را بازنشانی نمی‌کند. اگر قبلاً .env موجود بود، تنظیمات DB آن حفظ می‌شوند. برای تست محلی SEED_DEMO_USERS=true و برای production مقدار false باشد.

نام‌های نمونه: admin، manager، technician، hardware، software، support و warehouse. کاربر technician دو نقش تولید و سخت‌افزار دارد. ابتدا در http://localhost:3000/login وارد شوید؛ سپس پنل /admin و تغییر رمز /account را بررسی کنید. پس از تغییر نقش/وضعیت/رمز، نشست‌های کاربر بسته می‌شوند. مهلت پیش‌فرض عدم فعالیت ۳۰ دقیقه، قفل پس از ۵ تلاش برای ۱۵ دقیقه و حداکثر عمر نشست ۲۴ ساعت است. مقادیر امنیت در پنل قابل تنظیم‌اند.

## آزمون‌ها

```powershell
cd E:\Atlas\Atlas_codebase
npm run typecheck
npm test
npm run test:e2e
npm run build
```

تست واحد: اعتبار تاریخ جلالی و تبدیل UTC. تست e2e: دسکتاپ و تبلت، RTL، Ctrl+K، ناوبری، تب‌های دستگاه، نبود درخواست خارجی، خطای JavaScript و health endpoint. در ویندوز، Chrome موجود در مسیر استاندارد به‌صورت خودکار استفاده می‌شود و دانلود دیگری لازم نیست. با متغیر ATLAS_BROWSER_CHANNEL می‌توان کانال رسمی دیگری مانند msedge انتخاب کرد. در Linux/CI مرورگر Chromium پیش‌فرض حفظ می‌شود. اسکریپت browsers:install مرورگر را در .cache/ms-playwright داخل پروژه نصب می‌کند؛ این پوشه در Git نادیده گرفته می‌شود. خطای 403 با متن عدم ارائه سرویس در موقعیت فعلی، محدودیت سرور دانلود است و با تکرار نصب حل نمی‌شود.

test:e2e ابتدا یک DB جدا با نام atlas_e2e_* در PostgreSQL محلی ایجاد می‌کند، migration و seed را روی آن اجرا می‌کند و سپس سناریوها را اجرا می‌کند؛ داده اصلی reset یا حذف نمی‌شود. اطلاعات محلی این DB در .cache/e2e-database.json است و DB برای بازبینی باقی می‌ماند. این دستور در محیط توسعه با دسترسی ایجاد DB اجرا شود. test:e2e:public فقط سناریوهای مستقل از DB است و جایگزین تست کامل نیست.

تست‌ها سرور جداگانه پورت 3100 با خروجی .next-e2e-3100 دارند و به dev server پورت 3000 دست نمی‌زنند. با ATLAS_E2E_PORT می‌توان پورت تست را عوض کرد. تست تبلت شبیه‌سازی viewport در Chrome است و Safari واقعی محسوب نمی‌شود. هشدارهای install-scripts برای سه نسخه مشخص prisma@7.10.1، @prisma/engines@7.10.1 و esbuild@0.28.2 با allowScripts محدود در package.json مدیریت شده‌اند؛ اسکریپت همه پکیج‌ها آزاد نشده است. به‌دلیل خطای junction ویندوز عامل در Turbopack، dev/build با گزینه رسمی --webpack اجرا می‌شوند.

برای مرور دستی، صفحه اصلی را باز کنید؛ Ctrl+K و جستجوی «دستگاه» را امتحان کنید، شناسنامه نمونه را باز کنید و پنج تب را مرور کنید. در صفحه اصلی تقویم جلالی را با تاریخ معتبر و نامعتبر آزمایش کنید. در عرض تبلت، منوی کشویی را باز کنید و با Escape ببندید.

ورود، مدیریت و Audit در M1 واقعی‌اند. کاتالوگ و BOM در M2، قطعات تست‌شده در M3 و سفارش/شناسنامه واقعی دستگاه در M4 پیاده شده‌اند. مسیرهای `/orders` و `/units` داده واقعی دارند؛ داشبورد اصلی در M6 داده واقعی دارد؛ `/units/demo` همچنان نمونه است. اصلاحات باز M2 جدا باقی می‌مانند. راهنمای M4 و اجرای migration در [docs/M4-STATUS.md](docs/M4-STATUS.md) و API در [docs/M4-API.md](docs/M4-API.md) است. مدیر تولید اجازه ثبت و کنترل سفارش و دستگاه را دارد؛ الگوی شناسه و شمارنده مختص ادمین است.

## پایگاه داده و ساختار

Prisma 7 با PostgreSQL adapter؛ M0 جدول SystemSetting را ساخت. M1 جدول‌های User، Role، UserRole، Session، AuthThrottle و AuditEvent را اضافه می‌کند. AuditEvent در PostgreSQL با trigger در برابر UPDATE/DELETE/TRUNCATE محافظت می‌شود. serviceها تغییر داده و ثبت Audit را در یک تراکنش انجام می‌دهند. توکن خام فقط در cookie امن است و hash آن در DB قرار دارد. رمز و hash و token در Audit ثبت نمی‌شوند. API داخلی در docs/M1-API.md و docs/openapi.yaml مستند است.

برای migration جدید `npm run db:migrate` و برای اعمال migration موجود `npm run db:deploy`. دستور `npm run db:reset` مخرب است و بدون اجازه صریح اجرا نمی‌شود. seed قابل تکرار است و رمز/نقش حساب موجود را تغییر نمی‌دهد. برای bootstrap ادمین production، SEED_ADMIN_USERNAME و SEED_ADMIN_PASSWORD را پیش از db:seed تنظیم و SEED_DEMO_USERS=false بگذارید. در production به HTTPS نیاز است؛ cookie با Secure صادر می‌شود.

منطق حوزه در `src/modules/<module>` قرار می‌گیرد؛ فولدرهای آینده فعلاً خالی‌اند. `src/modules/workflow/demo.ts` فقط داده نمونه بصری است. توکن‌های Tailwind 4 در `src/app/globals.css` با `@theme inline` متمرکزند. لاگ تست و فرم سفارش در `storage/` خارج از public با دانلود نیازمند ورود نگهداری می‌شوند؛ مستندات مراحل در فاز مربوط تکمیل می‌شود. نصب سریال دستگاه در M5 فعال است؛ گردش اجرای مراحل و تأیید مستقل در M6 فعال است؛ چک‌لیست الکترونیکی و چاپ A4/PDF در M7 فعال‌اند.

## Git و بکاپ

مخزن و commit M0 موجودند. طبق تصمیم کاربر، دستور git add و git commit پایان هر مرحله ارائه و توسط کاربر اجرا می‌شود. هیچ push خودکاری انجام نمی‌شود. .env، storage، .cache و خروجی build/test در Git نادیده گرفته می‌شوند.

Compose فعلی فقط PostgreSQL توسعه است. بسته استقرار کامل برنامه با HTTPS داخلی، بکاپ خودکار روزانه و آزمون بازیابی تا M10 تکمیل می‌شود. بکاپ تاییدشده فعلاً وجود ندارد؛ داده واقعی وارد نکنید. از `docker compose down -v` استفاده نکنید، چون volume داده را حذف می‌کند.
