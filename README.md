# HPDS Atlas

سامانه مدیریت فرآیند تولید HPDS. مرجع: `docs/requirements.md`؛ طراحی: `docs/UI-DESIGN.md`؛ فرض‌ها: `docs/ASSUMPTIONS.md`.

## وضعیت

M0 هنوز تکمیل و تایید نشده است. اسکلت Next.js، TypeScript strict، Tailwind 4، پایه‌های UI مبتنی بر Radix، رابط فارسی RTL، صفحات نمونه، تقویم جلالی، Compose و Prisma نوشته شده‌اند. فونت از پکیج محلی Vazirmatn بارگیری می‌شود و CDN ندارد. دریافت واقعی پکیج و فونت به نصب موفق npm وابسته است.

Docker و npm ping توسط کاربر روی سیستم تایید شده‌اند. وابستگی‌ها اکنون نصب‌اند؛ تولید Prisma Client، typecheck، چهار تست واحد و build موفق‌اند. dev server وضعیت Ready دارد. هر چهار سناریوی e2e با Chrome نصب‌شده روی دسکتاپ و تبلت موفق‌اند و تصاویر نمونه رابط بررسی شده‌اند. PostgreSQL توسط کاربر healthy گزارش شده ولی اتصال عامل به آن و نوشتن Git مجاز نیست؛ migration و seed پایگاه داده هنوز تایید نشده‌اند. مخزن Git ایجاد شده ولی commit ندارد. وضعیت دقیق در docs/M0-STATUS.md است.

## نصب و اجرا در PowerShell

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
npm run db:seed
npm run db:check
npm run dev
```

آدرس ثابت ارزیابی کاربر: http://localhost:3000 — برای تعیین صریح پورت: `npm run dev -- --port 3000`. این ترمینال باید هنگام ارزیابی باز بماند. تست‌های خودکار از پورت جداگانه 3100 استفاده می‌کنند.

فایل `.env` محلی با رمز تصادفی ساخته شده و در Git نادیده گرفته می‌شود. اگر موجود نبود، `.env.example` را به `.env` کپی کنید و هر دو placeholder رمز را با رمز یکسان تصادفی جایگزین کنید. رمز در DATABASE_URL باید URL-encode شود؛ رمز تولیدشده اولیه فقط حروف و اعداد دارد. فایل env یا رمز را ارسال یا commit نکنید. PostgreSQL مستقیم لازم نیست.

## آزمون M0

```powershell
npm run typecheck
npm test
npm run test:e2e
npm run build
```

تست واحد: اعتبار تاریخ جلالی و تبدیل UTC. تست e2e: دسکتاپ و تبلت، RTL، Ctrl+K، ناوبری، تب‌های دستگاه، نبود درخواست خارجی، خطای JavaScript و health endpoint. در ویندوز، Chrome موجود در مسیر استاندارد به‌صورت خودکار استفاده می‌شود و دانلود دیگری لازم نیست. با متغیر ATLAS_BROWSER_CHANNEL می‌توان کانال رسمی دیگری مانند msedge انتخاب کرد. در Linux/CI مرورگر Chromium پیش‌فرض حفظ می‌شود. اسکریپت browsers:install مرورگر را در .cache/ms-playwright داخل پروژه نصب می‌کند؛ این پوشه در Git نادیده گرفته می‌شود. خطای 403 با متن عدم ارائه سرویس در موقعیت فعلی، محدودیت سرور دانلود است و با تکرار نصب حل نمی‌شود.

تست‌ها سرور جداگانه پورت 3100 با خروجی .next-e2e دارند و به dev server پورت 3000 دست نمی‌زنند. تست تبلت شبیه‌سازی viewport در Chrome است و تست Safari واقعی محسوب نمی‌شود. هشدارهای install-scripts برای سه نسخه مشخص prisma@7.10.1، @prisma/engines@7.10.1 و esbuild@0.28.2 با allowScripts محدود در package.json مدیریت شده‌اند؛ اجرای اسکریپت همه پکیج‌ها به‌طور عمومی آزاد نشده است.

برای مرور دستی، صفحه اصلی را باز کنید؛ Ctrl+K و جستجوی «دستگاه» را امتحان کنید، شناسنامه نمونه را باز کنید و پنج تب را مرور کنید. در صفحه اصلی تقویم جلالی را با تاریخ معتبر و نامعتبر آزمایش کنید. در عرض تبلت، منوی کشویی را باز کنید و با Escape ببندید.

این نسخه داده نمایشی دارد و عملیات تولید ذخیره نمی‌کند. همه ردیف‌های نمونه به یک شناسنامه نمایشی می‌روند. ورود واقعی، Seed ادمین و کاربران چندنقشی در M1 ساخته می‌شوند؛ در M0 نام کاربری/رمز وجود ندارد. `/login` این موضوع را توضیح می‌دهد. کاتالوگ، قطعات تست‌شده و سفارش واقعی در مراحل مربوط اضافه می‌شوند.

## پایگاه داده و ساختار

Prisma 7 با PostgreSQL adapter؛ M0 فقط جدول تنظیمات زیرساختی و seed قابل تکرار دارد. برای migration جدید `npm run db:migrate` و برای اعمال migration موجود `npm run db:deploy`. دستور `npm run db:reset` مخرب است و بدون اجازه صریح اجرا نمی‌شود.

منطق حوزه در `src/modules/<module>` قرار می‌گیرد؛ فولدرهای آینده فعلاً خالی‌اند. `src/modules/workflow/demo.ts` فقط داده نمونه بصری است. توکن‌های Tailwind 4 در `src/app/globals.css` با `@theme inline` متمرکزند. فایل‌ها در `storage/` خارج از public نگهداری خواهند شد؛ سرویس دسترسی امن فایل در M6 اضافه می‌شود.

## Git و بکاپ

عامل اجازه ایجاد `.git` نداشت؛ یک‌بار در PowerShell عادی `git init` اجرا شود. پس از نصب موفق، فایل lock و کد بررسی‌شده در commit M0 ثبت می‌شوند. push خودکار انجام نمی‌شود.

Compose فعلی فقط PostgreSQL توسعه است. بسته استقرار کامل برنامه با HTTPS داخلی، بکاپ خودکار روزانه و آزمون بازیابی تا M10 تکمیل می‌شود. بکاپ تاییدشده فعلاً وجود ندارد؛ داده واقعی وارد نکنید. از `docker compose down -v` استفاده نکنید، چون volume داده را حذف می‌کند.
