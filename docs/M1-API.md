# API داخلی مرحله یک

مرجع NFR-15، AUTH و ADM. تمام پاسخ‌ها JSON هستند؛ body درخواست تغییردهنده application/json است. نشست از cookie خوانده می‌شود؛ token در URL یا localStorage قرار نمی‌گیرد. endpoint خارجی و API Key فعال نیست.

| روش | مسیر | دسترسی | کاربرد |
| --- | --- | --- | --- |
| GET | /api/health | عمومی | زنده بودن برنامه؛ وضعیت DB یا اطلاعات حساس نمی‌دهد |
| POST | /api/auth/login | عمومی با بررسی مبدا | username، password؛ ایجاد cookie |
| POST | /api/auth/logout | نشست در صورت وجود | خروج و حذف cookie |
| GET | /api/auth/me | کاربر واردشده | اطلاعات حداقلی خود کاربر و نقش‌ها |
| POST | /api/auth/activity | کاربر واردشده | ثبت تعامل واقعی و کنترل عدم فعالیت |
| POST | /api/auth/password | کاربر واردشده | currentPassword، newPassword؛ بستن همه نشست‌ها |
| GET | /api/admin/overview | حداقل یک مجوز مدیریت | فقط داده بخش‌هایی که کاربر مجوزشان را دارد |
| POST | /api/admin/users | users.manage | username، displayName، active، roleIds، password |
| PATCH | /api/admin/users/{id} | users.manage | username، displayName، active، roleIds |
| POST | /api/admin/users/{id}/password | users.manage | password؛ بازنشانی و بستن نشست‌ها |
| POST | /api/admin/roles | roles.manage | code، name، permissions |
| PATCH | /api/admin/roles/{id} | roles.manage | عنوان و مجوزها؛ کد ثابت |
| PATCH | /api/admin/security | settings.manage | idleMinutes، maxFailures، lockMinutes |
| GET | /api/admin/audit?q=&page=1 | audit.read | جستجو و ۳۰ رویداد در هر صفحه |

پاسخ خطا: `{ "error": "پیام فارسی" }`. کدهای اصلی: 400 ورودی نامعتبر، 401 نیاز به ورود، 403 دسترسی/مبدا غیرمجاز، 404 رکورد یا مسیر ناموجود، 409 نام تکراری، 500 خطای سرویس. نسخه OpenAPI ماشین‌خوان در docs/openapi.yaml نگهداری می‌شود.
