# API داخلی M2

تمام مسیرهای کاتالوگ به نشست معتبر نیاز دارند؛ همه کاربران مشاهده می‌کنند و نوشتن به `catalog.manage` نیاز دارد. درخواست‌های تغییردهنده JSON و هم‌مبدأ هستند. خطاها به‌شکل `{ error: string }` برمی‌گردند: 400 اعتبارسنجی، 401 نشست، 403 دسترسی/مبدأ، 404 رکورد/مسیر، 409 تکرار یا تعارض نسخه، 413 حجم و 415 نوع محتوا.

| روش | مسیر | کاربرد |
| --- | --- | --- |
| GET | `/api/catalog` | categories، parts، products، customers، boms، alternatives و canManage |
| POST | `/api/catalog/categories` | ساخت دسته؛ name، serialPolicy، requiresTest، active |
| PATCH | `/api/catalog/categories/{id}` | ویرایش دسته بدون حذف سوابق |
| POST/PATCH | `/api/catalog/parts[/{id}]` | categoryId، partNumber، name، manufacturer، description، active، alternativeIds |
| POST/PATCH | `/api/catalog/products[/{id}]` | partNumber، name، family، unitType، chassisBrand، controllerModel، description، active |
| POST/PATCH | `/api/catalog/customers[/{id}]` | name، code، description، active |
| POST | `/api/catalog/boms` | انتشار نسخه جدید؛ ویرایش/حذف نسخه قبلی API ندارد |
| POST | `/api/catalog/import/preview` | خواندن Excel و گزارش اولیه؛ بدون نوشتن در DB |
| POST | `/api/catalog/import/validate` | بررسی پیش‌نمایش اصلاح‌شده و تعارض با داده موجود |
| POST | `/api/catalog/import/commit` | اعتبارسنجی مجدد و ثبت اتمیک؛ بدون اعتماد به نتیجه قبلی کلاینت |

## BOM

بدنه انتشار شامل productModelId، expectedLatestVersion، derivedFromId، customerId، orderReference، reason و rows است. expectedLatestVersion برابر بالاترین شماره نسخه همین محصول در زمان شروع ویرایش است؛ اولین نسخه صفر ارسال می‌کند. برنده انتشار هم‌زمان نسخه بعدی را می‌گیرد و دیگری 409 می‌گیرد.

هر ردیف شامل categoryId، partModelId (برای متغیر قابل null)، quantity، variable، optional، alternativeIds و notes است. ردیف ثابت باید قطعه داشته باشد؛ تعداد صفر فقط برای ردیف اختیاری مجاز است. جایگزین‌های قطعه ثابت باید در کاتالوگ به‌عنوان جایگزین مجاز ثبت شده باشند. مشتری/مرجع سفارش به نسخه مبدأ همان محصول نیاز دارد. reason همیشه الزامی است.

فیلد rows در DB یک snapshot شامل فیلدهای ورودی به‌اضافه نام دسته، سیاست سریال و الزام تست، نام و پارت‌نامبر قطعه و مشخصات جایگزین‌ها است. تغییر بعدی کاتالوگ، متن نسخه قبلی را عوض نمی‌کند. FK واقعی محصول، مشتری و نسخه مبدأ در DB وجود دارد. اتصال دستگاه به نسخه BOM در مرحله ایجاد دستگاه اضافه می‌شود.

## Excel

پیش‌نمایش فایل‌های همراه پروژه: `{ "source": "project" }`.

پیش‌نمایش فایل‌های انتخاب‌شده: source برابر upload و productsFile/componentsFile برابر base64 بایت‌های XLSX هستند؛ هر فایل حداکثر ۱ مگابایت. فرمول‌ها پذیرفته نمی‌شوند. حداکثر ۱۰۰ شیت، ۴۰۰۰ ردیف و ۵۰ ستون در هر شیت. فایل‌های با ساختار متفاوت باید ابتدا اصلاح شوند.

خروجی preview/validate شامل plan، issues و hash است. plan شامل products، rows و excluded است. source هر ردیف محل آن را در فایل نشان می‌دهد؛ skip انتخاب صریح عدم ورود است. فرستادن plan به validate خطاهای فعلی را تازه می‌کند؛ commit همان plan را دوباره سمت سرور بررسی می‌کند.

ثبت نهایی بدون تأیید جداگانه نتیجه پیش‌نمایش در API هم اعتبارسنجی می‌شود. وجود خطا هیچ نوشتنی ایجاد نمی‌کند. همان محتوای plan فقط یک CatalogImport می‌سازد؛ ورودی جدید با BOM بدون تغییر نسخه تازه نمی‌سازد. اطلاعات موجود حفظ و هشدار داده می‌شود. ردیف‌های کنارگذاشته‌شده در گزارش پایدار ثبت می‌شوند. اجرای تراکنش با تغییر نقش‌ها و انتشار BOM هم‌زمان سریال می‌شود.
