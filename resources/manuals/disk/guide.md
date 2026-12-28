# تست دیسک

## مقدمه

در این مستند مراحل اجرای تست‌ ارزیابی عملکرد DISK توضیح داده می‌شود. گزارش نهایی این تست درایو های سالم و خراب را برای کاربر مشخص می سازد. این درایو ها باید برند، مدل و ظرفیت یکسان داشته باشند .  لطفا تمام مراحل را به دقت مطالعه و اجرا بفرمایید تا از صحت تست‌ اطمینان حاصل شود.

## موارد لازم جهت تست

| Device | Model | Limitation |
| --- | --- | --- |
| Chassis | All | just use supermicro |
| RC | 9560 | Complete |
| RC | 9361 | Incomplete |
| OS | sab-os-se | v5.2.4 |

تذکر: احتمال اسکریپت روی تمامی نسخ KS مبتنی‌بر Rocky درست کار کند اما به هیچ عنوان از KSهای مبتنی‌بر Centos مانند 4.3.4 استفاده نشود.

## دیسک‌های پشتیبانی شده توسط اسکریپت

| Disk Type | Model |
| --- | --- |
| SAS HDD | SEAGATE ST900MP0006 |
| SAS HDD | SEAGATE ST1800MM0129 |
| SAS HDD | SEAGATE ST16000NM004J |
| SAS HDD | SEAGATE ST1200MM0009 |
| SAS HDD | SEAGATE ST8000NM0075 |
| SAS HDD | SEAGATE ST600MP0005 |
| SAS HDD | HP EG002400JWJNT |
| SAS SSD | KIOXIA KPM7WRUG7T68 |
| SAS SSD | KIOXIA KPM7WRUG3T84 |
| SAS SSD | SAMSUNG MZILT7T6HALA/007 |
| SAS SSD | SAMSUNG MZILT3T8HBLS/007 |
| SAS SSD | SAMSUNG MZILG7T6HBLA/A07 |
| SATA SSD | SAMSUNG MZ7KM1T9HMJP-00005 |
| SATA SSD | Micron_5100_MTFDDAK3T8TBY |
| SATA SSD | Micron_5100_MTFDDAK7T6TBY |
| SATA SSD | Micron_5100_MTFDDAK1T9TBY |
| SATA SSD | ATA Samsung SSD 870 EVO 250GB |
| SATA SSD | ATA Samsung SSD 870 EVO 500GB |
| SATA SSD | ATA Samsung SSD 870 EVO 1TB |

## انواع تست‌های فایل config.sh

1- تست RUN_PRETEST:  قبل از اجرا هر تستی SMART دیسک‌ها را بررسی می‌کند و یک گزارش اولیه ارائه می‌دهد تا در صورت وجود مشکل از ادامه روند تست‌ها جلوگیری شود. مقدار true به معنی فعال کردن  و مقدار false به معنی غیرفعال کردن این تست است.

2- تست RUN_SHORT_TEST: این تست شامل تست short test دیسک‌ها می‌شود. بعد از اجرا، SMART دیسک‌ها را بررسی می‌کند و یک گزارش اولیه ارائه می‌دهد تا در صورت وجود مشکل از ادامه روند تست‌ها جلوگیری شود. مقدار true به معنی فعال کردن  و مقدار false به معنی غیرفعال کردن این تست است.

3- تست RUN_LONG_TEST: این تست شامل تست long test دیسک‌ها می‌شود. بعد از اجرا، SMART دیسک‌ها را بررسی می‌کند و یک گزارش اولیه ارائه می‌دهد تا در صورت وجود مشکل از ادامه روند تست‌ها جلوگیری شود. مقدار true به معنی فعال کردن  و مقدار false به معنی غیرفعال کردن این تست است.

4- تست RUN_FIO_TEST: این تست شامل تست fio دیسک‌ها می‌شود. بعد از اجرا، کارایی دیسک‌ها را بررسی می‌کند و یک گزارش اولیه ارائه می‌دهد. مقدار true به معنی فعال کردن  و مقدار false به معنی غیرفعال کردن این تست است.

5- مقدار DEFAULT_CONCURRENT_FIO_TESTS: از آنجایی که تست FIO ممکن است کل منابع سامانه را درگیر کند می‌توان تعداد تست‌های FIO که با هم اجرا می‌شوند را محدود کرد.

## نحوه اجرا تست

به منظور انجام تست کافی است تنها تنظیمات مورد نظر خود در فایل config.sh را انجام دهید. توصیه می‌شود در تمامی موارد (به جز موارد خاص) به حالت زیر عمل شود:

~~~
RUN_PRETEST="true" # true means run, false means skip
RUN_SHORT_TEST="true" # true means run, false means skip
RUN_LONG_TEST="true" # true means run, false means skip
RUN_FIO_TEST="true" # true means run, false means skip
DEFAULT_CONCURRENT_FIO_TESTS="12" # 12 means run 12 separate fio tests on 12 disks concurrently
~~~

Code Block 1 Test Setup

سپس کافی است وارد پوشه زیر شود و بعد تبدیل اسکریپت‌ها به حالت اجرایی، اسکریپت main را اجرا کنید:

~~~
cd <path_to_script>/disk_burn_process/Disk
chmod +x *
./main.sh
~~~

Code Block 2 System Command

## نحوه بررسی گزارش

در طول اجرا می‌توانید فایل زیر را بررسی کنید تا ببینید اسکریپت در چه مرحله از اجرا قرار دارد:

~~~
tail -f <path_to_script>/disk_burn_process/logs/log.log
~~~

Code Block 3 System Command

بعد از اتمام اجرا یا توقف اجرا بدلیل خطا:
در صورتی که هر خطایی در مسیر زیر مشاهده کردید، حتما مشکلی در زمان تست به وجود آمده است:

~~~
cat <path_to_script>/disk_burn_process/logs/log.log | grep -i error
~~~

Code Block 4 System Command

به منظور بررسی دقیق و گزارش هریک از تست‌ها، فایل‌ها در مسیر بررسی شوند ( در صورتی که واژه Fail در این فایل‌ها پیدا شد یعنی آن تست یا دیسک مشکل دارد):

~~~
<path_to_script>/disk_burn_process/report_result/pretest_report
<path_to_script>/disk_burn_process/report_result/shorttest_report
<path_to_script>/disk_burn_process/report_result/longtest_report
<path_to_script>/disk_burn_process/report_result/fio_report
~~~

Code Block 5 File Pathes

چندین دایرکتوری به نام‌های زیر ساخته می‌شود که ریز نتایج را نشان می‌دهد. لزومی به بررسی آنها نیست مگر در موارد خاص و یافتن علت برخی خطاها

~~~
<path_to_script>/disk_burn_process/pretest
<path_to_script>/disk_burn_process/shorttest
<path_to_script>/disk_burn_process/longtest
<path_to_script>/disk_burn_process/fio_result
~~~

Code Block 6 Directory Names
