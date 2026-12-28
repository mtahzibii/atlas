# تست کارت iSCSI — اجرای تست

## چکیده

در این مستند مراحل اجرای تست‌ ارزیابی عملکرد کارتهای iSCSI  توضیح داده می‌شود. این کارت ها می توانند از نوع تغییریافته ی HPDS (مخصوص MX) یا از نوع کارت های iSCSI عادی باشند و اجرای تست ها هیچ تفاوتی نخواهد داشت و صرفا نحوه ی اتصال کابلها متفاوت خواهد بود.  لطفا تمام مراحل را به دقت مطالعه و اجرا بفرمایید تا از صحت تست‌ها اطمینان حاصل شود.

برای اجرای اسکرپت لازم است در هر دو نود سیستم عامل CentOS 7.5 و پکیج های مربوطه  نصب شود و یا می‌توانید سیستم عامل و پکیج های مورد نیاز را بروی دو نود کلون نمایید.

راهنمای بازیابی کلون بروی فلش مموری یا هر نوع حافظه جانبی دیگری، در مستند زیر قرار دارد.
[iSCSI Card Testing for Production: FlashMemory Setup](https://confluence.hpds.ir/display/KB/iSCSI+Card+Testing+for+Production%3A+FlashMemory+Setup)

راهنمای نصب سیسم عامل در لینک زیر قرار دارد.
[iSCSI Card Testing OS Setup](http://confluence.hpds.ir/display/KB/iSCSI+Card+Testing+OS+Setup?src=contextnavpagetreemode)

## انواع تست های مورد نیاز

۱- تست PING-TIME برروی یک پورت (تکرار برای همه پورتها)

۲- تست پهنای باند برروی یک پورت (تکرار برای همه پورتها)

۳- تست پهنای باند + PING_TIME بصورت همزمان از یک  پورت  (تکرار برای همه پورتها)

۴-تست PING-TIME همزمان از ترکیب های متفاوت پورت ها  (۲ تایی و ۴ تایی)

۵- تست پهنای باند همزمان از ترکیب های متفاوت پورت ها (۲ تایی و ۴ تایی)

۶- تست پهنای باند و  PING_TIME بصورت همزمان از ترکیب های متفاوت پورت ها (۲ تایی و ۴ تایی)

مرحله long test  شامل تست پهنای باند و  PING_TIME بصورت همزمان از 4 پورت است.

مرحله short test تست های ۱ تا 6 بغیر از تست پهنای باند و  PING_TIME (بصورت همزمان از 4 پورت) را شامل می‌شود .

## معماری لازم برای اجرای تست ها

در این تست از دو نود با پیکربندی حداقلی استفاده می‌شود یعنی در مادربورد هر یک از نود ها بغیر از قطعاتی از قبیل CPU, RAMو کارت iSCSI مورد نظر قطعه دیگری‌(مانند RAID Controller) استفاده نمی‌شود. توصیه اکید می شود که تمامی قطعات مورد استفاده در دو نود یکسان باشند.

در این تست ها، برروی هر نود یک کارت iSCSI قرار دارد و مجموعا دو کارت در تست ها وجود دارد. یکی از دو کارت می بایست از قبل تست شده و به عنوان کارت مرجع سالم استفاده می شود.

کارت های iSCSI مورد استفاده شامل ۴ پورت است .‌تمام پورت های کارت iSCSI تحت تست به پورت های متناظر در کارت مرجع متصل می‌شوند، منظورمان از پورت های متناظر در این معماری، جفت پورت معادل از نظر جایگاه فیزیکی در کارت های iSCSI می‌باشد. در کارت های تغییر یافته HPDS، پورت های اضافه شده بجای پورت های اصلی مورد استفاده قرار می‌گیرند. از این جهت جایگاه فیزیکی انها معادل جایگاه پورتی است که گذرگاه داده منتهی به پورت اضافه شده از آن، گرفته شده است.

لازم بذکر است در حالت کلی، جهت بدست اوردن داده های معیار برای کارایی/عملکرد کارت ها برای دو نود مورد استفاده در تست ها، یکبار روی هر دو نود  کارت های iSCSI عادی‌ (تغییرنیافته) نصب شود و تست اجرا گردد، در این مرحله فرقی نمی‌کند که اسکریپت روی کدام یک از نود ها اجرا شود.

بعد از بدست اوردن داده های معیار یکی از نود ها بعنوان نود میزبان "کارت های تغییر یافته HPDS" در نظر گرفته شود و هر کارت مورد نظر برای تست روی این نود نصب شود.  لازم بذکر است اسکریپت طراحی شده نیز باید روی این نود اجرا شود.

نکته: اسکریپت فعلی برای کارت های 4 پورت 1Gbps شرکت HPE با مشخصات زیر طراحی شده است و هرگونه تغییردرکارت نیاز به تغییراسکریپت دارد.

Card Model: Hewlett-Packard Company Ethernet 1Gb 4-port 331T Adapter

Chip Model: Broadcom Limited NetXtreme BCM5719 Gigabit Ethernet PCIe (rev 01)

or

Chip Model: Broadcom Inc. and subsidiaries NetXtreme BCM5719 Gigabit Ethernet PCIe (rev 01)

### شماتیک معماری اتصالات

شماتیک اتصالات برای ارزیابی کارت تغییریافته HPDS

![شکل 1 — شماتیک معماری اتصالات](/api/documents/manual-assets/iscsi-test/image1.png)

شماتیک اتصالات برای ارزیابی کارت اصلی

![شکل 2 — شماتیک معماری اتصالات](/api/documents/manual-assets/iscsi-test/image2.png)

## نحوه اجرای تست

ریپو اسکریپت های طراحی شده برای این تست در آدرس [http://gitlab.hpds.ir/novin1/iSCSI_Card_Tester](http://gitlab.hpds.ir/novin1/iSCSI_Card_Tester) موجود است.

در لینک فوق فایل اجرایی (دارای پسوند .sh) با نام‌های iSCSI_test.sh قرار داده شده است.ابتدا فایل ها را از git دانلود کرده و به دیرکتوری دلخواه در سامانه آپلود کنید.

### مراحل تست

جهت ارزیابی لازم و کافی یک کارت iSCSI، این تست باید در دو مرحله اجرا شود. ابتدا مرحله short test باید اجرا شود (که حدود ۳۰ دقیقه زمان می برد). اگر نتایج این مرحله موفق آمیز گزارش شود، با احتمال زیاد کارت سالم است اما برای اطمینان بالاتر لازم است که مرحله دوم تست تحت عنوان long test اجرا شود. این تست بمدت 4 ساعت تمام پورت ها را با بارحداکثری ارزیابی می کند.

نکته: اگر تست (short یا long) در اوایل اجرا که عملیات آی پی دادن پورتهای کارتهای iSCSI است با مشکل مواجه شود، اسکریپت stop می شود و گزارشی داده نمی شود. این رویداد معمولا نشان دهنده وجود قطعی احتمالی در یک پورت فیزیکی کارت یا اتصالات کابلهای مربوطه است که IP دادن و همچنین ping اولیه برقرار نشده است.

نکته: تست تحت عنوان long test به عنوان burn test برای کارت های iSCSI هم قابل استفاده است.

نکته: چنانچه در حین اجرا، تست متوقف شود و یا به هر دلیل (بوسیله کلید های CTRL+X ) اجرای تست را متوقف کردید، بعد از خروج از تست، اسکریپت iperfTermination.sh را اجرا نمایید،‌ این اسکریپت، ابزار تست پهنای باند را به درستی پاک سازی می کند که در صورت اجرای مجدد تست مشکلی ایجاد نشود. این اسکریپت در ادرس ریپو قرار دارد.

نکته: چنانچه در حین اجرا از تست خارج شدید و تمایل به بررسی نتایج تست در بازه زمانی اجرای تست را داشتید اسکریپت parser.sh را اجرا نمایید. این اسکریپت در ادرس ریپو قرار دارد.

نکته: درصورت اجرا کامل اسکریپت در مرحله long test فایل های ایجاد شده‌ی quad-port-parallel-ping و quad-port-parallel-iperf  حداقل باید شامل 35500 خط رکورد باشند.

### پاک‌سازی گزارش‌های تستهای قبلی

ابتدا وارد پوشه ی اسکریپت ها شوید. سپس دستورات زیر را اجرا کنید.

~~~
rm -rf results
rm -rf reports
rm -rf temp_files
rm  report.txt
~~~

### اجرای تست

اسکریپت iSCSI_test.sh را اجرا کرده و خروجی آن (مربوط به ping_time   و پهنای باند بدست امده ) را بررسی کنید. برای اجرا، در دیرکتوری اسکریپت ها، دستور زیر را وارد کنید:

~~~
./iSCSI_test.sh
~~~

سپس بترتیب اطلاعاتی از قبیل:

1-ادرس ای پی مربوط به رابط کاربری سامانه CLIENT،‌ مرحله ۲- شماره سریال های کارت های مورد استفاده 3-مرحله تست (short/long) را وارد نمایید.

مثال:

~~~
172.20.12.147 1ch827031k 1ch8130938 short
~~~

در حین اجرا اسکریپت، محیط shell وضعیت اجرا هر یک از تست های تشکیل دهنده اسکریپت را نشان می‌دهد. هرگروه تست از چندین تست تشکیل شده است که با فرمت زیر در محیط  های  shell و فایل گزارش متمایز می‌شوند.

~~~
<<<< Test Group #: test title Port # >>>>>>>>>>>
~~~

example:

~~~
<<<< Test Group 1: one cable ping+iperf simultaneous test >>>>>>>>>>>
~~~

نتیجه پایان هر تست مستقل  به فرمت زیر می‌باشد :
اگر نتیجه تست شرایط مورد نظر را براورده نکند پیغام FAILED نمایش داده می‌شود .

~~~
............. test title Port #  : PASS / FAILED
~~~

example:

~~~
............. one cable ping+iperf simultaneous test Port 0  : FAILED
~~~

همچنین تست های زیرمجموعه در هر تست مستقل بفرمت زیر ثبت میشوند: (خط ابتدا و انتهای کد توضیح داده شده است)
جزییات خروجی هر تست امکان عیب یابی را فراهم می‌نماید. در مثال زیر تست one cable ping+iperf simultaneous test Port 2  ناموفق(FAILED) گزارش شده است. با نگاه به جزئیات گزارش درمی‌یابیم که اشکال در تست پهنای باند در پورت شماره ۲ ایجاد شده است.

~~~
.............Test Group 1: one cable ping+iperf simultaneous test Port 1  : PASS 
----- Port 2 Testing:
one_cable_ping_parallel_port_2 successful
Test  PASSED.
one_cable_iperf_parallel_port_2 FAILED. (bandwith(Gbits/sec)) is LOW!
Test  FAILED.
............. one cable ping+iperf simultaneous test Port 2  : FAILED
~~~

اسکریپت مورد نظر 10 فایل خروجی تولید می‌کند.

فایل های خروجی در پوشه forexcel قرار داردند این پوشه در ادرس اجرای اسکریپت ایجاد می‌شود.

فرمت فایل های خروجی بصورت زیر است:

~~~
0.212,0.203,0.213,0.192
0.188,0.205,0.202,0.198
0.213,0.199,0.213,0.205
0.184,0.194,0.184,0.184
0.197,0.206,0.196,0.191
0.204,0.201,0.195,0.205
0.185,0.196,0.186,0.187
             .
             .
             .
             .
 
0.206,0.198,0.209,0.190
0.184,0.196,0.191,0.185
0.194,0.208,0.195,0.193
0.191,0.197,0.213,0.193
0.184,0.195,0.182,0.185
0.193,0.202,0.195,0.194
~~~

## فایل های خروجی

اسکریپت تست چهار نوع فایل تولید می کند که سه نوع آن بسیارحیاتی هستند. (۱) فایل خلاصه گزارش تست (report.txt)،  (۲) فایل statistics.txt (خلاصه تحلیل های آماری اسکریپت)، (۳) فایل های نمودارهای تولیدشده در پوشه ی reports/diagrams و (۴) جزيیات dump شده از وضعیت پورتها در حین تست که بیشتر برای debugging اسکریپت مورد استفاده قرار می گیرد (پوشه results).

## شناسایی کارت سالم و ناسالم

ابتدا بخش آخر فایل report.txt را با نام  (Summary of Tests) چک کنید.  در صورت مشاهده ی Number of Failed Group Tests و Number of Failed Tests برابر با عدد صفر، کارت تست های موردنظر را قبول شده است. در صورت غیرصفر بودن هر کدام از این دو، کارت در حداقل یکی از پورت‌ها مشکل دارد و کارت قابل استفاده نیست.

تصویری بخشی از یک گزارش به صورت زیر است:

start of test system time : Sat Feb 17 20:24:18 +0330 2024

---------------------------------------------

iSCSI Card Under-Test Specification  :

Card Model: Hewlett-Packard Company Ethernet 1Gb 4-port 331T Adapter

Chip Model: Broadcom Limited NetXtreme BCM5719 Gigabit Ethernet PCIe (rev 01)

Serial Number : 321

iSCSI Reference Card Specification :

Card Model: Hewlett-Packard Company Ethernet 1Gb 4-port 331T Adapter

Chip Model: Broadcom Limited NetXtreme BCM5719 Gigabit Ethernet PCIe (rev 01)

Serial Numberr : 321

---------------------------------------------

<<<< Test Group 1: one cable ping+iperf simultaneous test >>>>>>>>>>>

----- Port 0 Testing:

.....

.....

....

-------------------------------------------------------------

-------------------- Summary  of Tests ----------------------

Number of Total Group Tests =7

Number of Passed Group Tests =7

Number of Failed Group Tests =0

..................statistics_results........................

for more detail check statistics.txt file at [address:/root/iSCSI_Card_Tester-develop/reports/](http://address/root/iSCSI_Card_Tester-develop/reports/)

-------------------- Summary  of Tests ----------------------

Number of Total Tests =9

Number of Passed Tests =9

Number of Failed Tests =0

final result: passed

حال اگر در پایان گزارش، حداقل یک تست fail شده وجود داشته باشد، می بایست گزارش دقیق تر بررسی شود که کدام تست قبول نشده است. در صورت غیرصفر بودن Number of Failed Group Tests، در فایل report، تست fail شده را بیابید و با استفاده از جدول زیر توضیحات مربوط به نوع تست و پورت درگیر را مطالعه کنید.

در صورتی که Number of Failed Tests عددی غیرصفر باشد، نتایج تحلیلی statistcs.txt را بررسی کنید و تست fail شده را بیابید. نمونه ای از بخشی از خروجی های statistics به صورت زیر است.

statistics

----------------------------------------------------------------------------

dual-port-single-iperf

desired bandwidth avg: avg>=0.90 Gbits/sec

desired bandwidth std: std<=0.01 Gbits/sec

port0_average=0.93

port0_standard_devation=0.03

port1_average=0.94

port1_standard_devation=0.01

port2_average=0.94

port2_standard_devation=0.01

port3_average=0.94

port3_standard_devation=0.00

test: FAIL

نکته: فایل statistics.txt  حاوی اطلاعات اماری برای هر کدام از تست ها است که با استفاده از فایل های ایجاد شده در پوشه forexcel  شاخص هایی از قبیل انحراف از معیار STD و مقدار میانگین AVG برای هر یک از پورت ها در هر تست محاسبه می کند، مقادیر محاسبه شده با  مقادیر معیار مقایسه می‌شوند و چنانچه شرایط قابل قبول داشته باشند، نتیجه تست pass اعلام می‌شود.

| گروه تست | تست های زیر مجموعه برای هر گروه تست | port number for each  pairs |
| --- | --- | --- |
| one cable ping-only test | one-single-ping-port-0.txt |  |
|  | one-single-ping-port-1.txt |  |
|  | one-single-ping-port-2.txt |  |
|  | one-single-ping-port-3.txt |  |
|  |  |  |
| <br><br> one cable iperf-only test | one-single-iperf-port-0.txt |  |
|  | one-single-iperf-port-1.txt |  |
|  | one-single-iperf-port-2.txt |  |
|  | one-single-iperf-port-3.txt |  |
|  |  |  |
| dual cable ping-only test | dual-AA-single-ping-pair-0.txtdual-BB-single-ping-pair-0.txt | 01 |
|  | dual-AA-single-ping-pair-2.txt<br>dual-BB-single-ping-pair-2.txt | 23 |
|  |  |  |
| dual cable ping-only test | dual-AA-single-iperf-pair-0.txt<br>dual-BB-single-iperf-pair-0.txt | 01 |
|  | dual-AA-single-iperf-pair-2.txt<br>dual-BB-single-iperf-pair-2.txt | 23 |
|  |  |  |
| QUAD cable IPERF ONLY test | quad-AA-single-iperf.txtquad-BB-single-iperf.txtquad-CC-single-iperf.txtquad-DD-single-iperf.txt | 0<br>1<br>2<br>3 |
|  |  |  |
| <br><br><br>one cable parallel test | one-parallel-iperf-port-0.txt<br>one-parallel-ping-port-0.txt |  |
|  | one-parallel-iperf-port-1.txt<br>one-parallel-ping-port-1txt |  |
|  | one-parallel-iperf-port-2.txt<br>one-parallel-ping-port-2.txt |  |
|  | one-parallel-iperf-port-3.txt<br>one-parallel-ping-port-3.txt |  |
|  |  |  |
| <br><br><br>DUAL cable -parallel test | dual-AA-parallel-iperf-pair-0.txt<br>dual-AA-parallel-ping-pair-0.txt<br>dual-BB-parallel-iperf-pair-0.txt<br>dual-BB-parallel-ping-pair-0.txt | 0<br>0<br>1<br>1 |
|  | dual-AA-parallel-iperf-pair-2.txt<br>dual-AA-parallel-ping-pair-2.txt<br>dual-BB-parallel-iperf-pair-2.txt<br>dual-BB-parallel-ping-pair-2.txt | 2<br>2<br>3<br>3 |
|  |  |  |
| QUAD cable -parallel test | quad-AA-parallel-iperf.txt<br>quad-AA-parallel-ping.txt<br>quad-BB-parallel-iperf.txt<br>quad-BB-parallel-ping.txt<br>quad-CC-parallel-iperf.txtquad-CC-parallel-ping.txt<br>quad-DD-parallel-iperf.txtquad-DD-parallel-ping.txt | 0<br>0<br>1<br>1<br>2<br>2<br>3<br>3 |
| number of group tests: 8 | number of tests : 20<br>number of files  : 44 |  |

تعاریف عبارات :

- عبارت های one, dual, quad نشان دهنده تعداد پورت های درگیر در تست به طور همزمان هستند. (quad به معنای چهار پورت همزمان است)

- عبارت های single, parallel وضعیت اجرای همزمان‌(parallel) یا غیرهمزمان (single) تست های ping و iperf را نشان می دهند.

- ping, iperf نوع تست را مشخص می کند در ping، پارامتر ping time و در iperf ‌پارامتر bandwidth ارزیابی می‌گردد.

- علامت # شماره پورت تحت تست را مشخص می کند.

- کلمه ی PAIR برای دسته های دوتایی از پورتها استفاده شده است.

- در دسته بندی پورت ها، دوتایی AA به معنای  پورت ها با شماره پایین تر وBB  پورت ها با شماره بالاتر است.  به  طور مثال PAIR2 شامل پورت های ۲ و ۳  است، که در اینجا AA پورت ۲ (در هاست و کلاینت) و BB پورت  3 (در هاست و کلاینت) را مشخص می‌کند.

چند مثال: عبارت dual-AA-single-iperf-pair-2  به معنای تست پهنای باند بر روی دو پورت 0 و 1  که در اینجا به صورت اختصاصی (از طریق ذکر کردن AA) نمایش یا توضیحات برای پورت 0 است.

عبارت dual-BB-parallel-ping-pair-2 به معنای تست پهنای باند و ping به صورت همزمان برروی دو پورت   2  و3  است که در اینجا به صورت اختصاصی (از طریق ذکر کردن BB) نمایش یا توضیحات تست ping  برای پورت 3 است.

## توضیحات اضافی جهت ارزیابی دستی نتایج

فایل های تجیمع شده در پوشه FOREXCEL  بصورت زیر امده است

| فایل های زیرمجموعه | فایل تجمیع شده |
| --- | --- |
| one-parallel-iperf-port-0<br>one-parallel-iperf-port-1<br>one-parallel-iperf-port-2<br>one-parallel-iperf-port-3 | <br>one-port-parallel-iperf |
| one-parallel-ping-port-0<br>one-parallel-ping-port-1<br>one-parallel-ping-port-2<br>one-parallel-ping-port-3 | one-port-parallel-ping |
| one cable-single-iperf-port-0 <br>one cable-single-iperf-port-1 <br>one cable-single-iperf-port-2 <br>one cable-single-iperf-port-3 | one-port-single-iperf |
| one cable-single-ping-port-0 <br>one cable-single-ping-port-1 <br>one cable-single-ping-port-2 <br>one cable-single-ping-port-3 | one-port-single-ping |
| dual cable-parallel-pair-0 dual cable-parallel-pair-2 | dual-port-parallel-ping<br>dual-port-parallel-iperf |
| dual cable-single-iperf-pair-0-AA <br>dual cable-single-iperf-pair-0-BB dual cable-single-iperf-pair-2-AA dual cable-single-iperf-pair-2-BB | dual-port-single-iperf |
| dual cable-single-ping-pair-0-AA <br>dual cable-single-ping-pair-0-BB <br>dual cable-single-ping-pair-2-AA <br>dual cable-single-ping-pair-2-BB | dual-port-single-ping |
| quad-AA-parallel-ping.txt<br>quad-BB-parallel-ping.txt<br>quad-CC-parallel-ping.txt<br>quad-DD-parallel-ping.txt<br>quad-AA-parallel-iperf.txt<br>quad-BB-parallel-iperf.txt<br>quad-CC-parallel-iperf.txt<br>quad-DD-parallel-iperf.txt | quad-port-parallel-iperf<br>quad-port-parallel-ping |
| quad-AA-single-iperf.txt<br>quad-BB-single-iperf.txt<br>quad-CC-single-iperf.txt<br>quad-DD-single-iperf.txt | quad-port-single-iperf |

### رسم نمودار در نرم افزار اکسل

پس از اجرای تست فایل های خروجی بدست آمده در آدرس results/forexcel/ ایجاد می شود.

فایل اکسل به نام iSCSI_card_chart.xlsx را از ریپو تست های iSCSI دانلود کنید و محتویات فایل های خروجی را مطابق راهنمای زیر، در جداول مربوط به هر نمودار فایل اکسل کپی نمایید . لازم به ذکر است که داده های هر فایل خروجی در ستون اول (پس از ستون Time) از نمودار مربوطه کپی شود.

| نام فایل | نمودار مربوطه | صفحه اکسل |
| --- | --- | --- |
| one-port-parallel-ping | One port-parallel test-ping result | <br>PARALLEL<br><br> |
| one-port-parallel-iperf | one port-parallel test -Bandwidth result |  |
| dual-port-parallel-iperf | dual port-parallel test-Bandwidth result |  |
| dual-port-parallel-ping | dual port-parallel test-ping result |  |
| quad-port-parallel-iperf | quad port-parallel test Bandwidth result |  |
| quad-port-parallel-ping | quad port-parallel test ping result |  |
| one-port-single-ping | One port-single test-ping result | PING |
| dual-port-single-ping | dual port-single test-ping result |  |
| one-port-single-iperf | one port-single test-Bandwidth result | <br>BANDWIDTH |
| dual-port-single-iperf | dual port-single test Bandwidth result |  |
| quad-port-single-iperf | quad port-single test Bandwidth result |  |

با کپی کردن داده‌های بدست آمده در فایل اکسل نمودار های مورد نظر حاصل  می‌شود. جدول نمودار های تک کابل شامل چهار ستون است این ستون ها نتایج مرتبط با یکی از چهار پورت موجود در کارت iscsi را نشان می‌دهد که همگی  در نمودار ثبت می‌شود، نمودار های تست دو کابل شامل ۶ ستون است چهار ستون اول نتایج مرتبط با یکی از چهار پورت و دو ستون اخر شاخص عملکرد مجموع در دو پورت مربوطه است در نمودار های تست دو کابل دو ستون اخر جهت ثبت در نمودار و نتیجه گیری تست استفاده می‌شود.جهت کپی کردن محتویات یک فایل خروجی باید هر یک از چهار ستون اعداد موجود در فایل به همان ترتیب داخل چهار ستون اول جدول مربوطه قرار گیرد.

### نمونه نمودار های تست ping برای یک کارت سالم

![شکل 3 — نمونه نمودار های تست ping برای یک کارت سالم](/api/documents/manual-assets/iscsi-test/image3.png)

![شکل 4 — نمونه نمودار های تست ping برای یک کارت سالم](/api/documents/manual-assets/iscsi-test/image4.png)

![شکل 5 — نمونه نمودار های تست ping برای یک کارت سالم](/api/documents/manual-assets/iscsi-test/image5.png)

![شکل 6 — نمونه نمودار های تست ping برای یک کارت سالم](/api/documents/manual-assets/iscsi-test/image6.png)

همچنین در مدت زمان اجرای تست باید تغییر جدی در خروجی دیده نشود. به عبارتی نباید variation در نمودار دیده شود و باید تقریبا پایدار باشد. مثلا در تست‌های واقعی برروی یک شاسی 2U-24 سوپرمیکرو این اعداد بین 1.8تا 2.5هستند. در صورت مشاهده ی تاخیرهای بالاتر از حد ذکر شده یا تغییرات چشمگیر در نمودار، این تست را Fail در نظر بگیرید و این مشکل مربوط به یکی از اتصالات یا کارت های iscsi خواهد بود.

### نمونه نمودار های تست پهنای باند برای یک کارت سالم

![شکل 7 — نمونه نمودار های تست پهنای باند برای یک کارت سالم](/api/documents/manual-assets/iscsi-test/image7.png)![شکل 8 — نمونه نمودار های تست پهنای باند برای یک کارت سالم](/api/documents/manual-assets/iscsi-test/image8.png)

![شکل 9 — نمونه نمودار های تست پهنای باند برای یک کارت سالم](/api/documents/manual-assets/iscsi-test/image9.png)

![شکل 10 — نمونه نمودار های تست پهنای باند برای یک کارت سالم](/api/documents/manual-assets/iscsi-test/image10.png)

![شکل 11 — نمونه نمودار های تست پهنای باند برای یک کارت سالم](/api/documents/manual-assets/iscsi-test/image11.png)![شکل 12 — نمونه نمودار های تست پهنای باند برای یک کارت سالم](/api/documents/manual-assets/iscsi-test/image12.png)

## معیارهای صحت سنجی کارت iSCSI

### ارزیابی نتایج تست پهنای باند از طریق مقادیر اماری

| وضعیت تست | شرایط موفقیت |  |
| --- | --- | --- |
|  | میانگین | انحراف از معیار |
| مجزا و تک پورت | avg>=0.9 GbpS | std<=0.01 |
| مجزا و دو پورت | avg>=0.9 GbpS | std<=0.01 |
| مجزا و چهار پورت | avg>=0.9 GbpS | std<=0.01 |
| همزمان و تک پورت | avg>=0.9 GbpS | std<=0.01 |
| همزمان و دو پورت | avg>=0.9 GbpS | std<=0.01 |
| همزمان و چهار پورت | avg>=0.9 GbpS | std<=0.01 |

### ارزیابی نتایج تست ping از طریق مقادیر اماری

| وضعیت تست | شرایط موفقیت |  |
| --- | --- | --- |
|  | میانگین | انجراف از معیار |
| مجزا و تک پورت | avg<=0.3 ms | std<=0.05 |
| مجزا و دو پورت | avg<=0.3 ms | std<=0.05 |
| همزمان و تک پورت | avg<=2.5 ms | std<=0.25 |
| همزمان و دو پورت | avg<=2.5 ms | std<=0.25 |
| همزمان و چهار پورت | avg<=2.5 ms | std<=0.25 |

و همچنین در مدت زمان اجرای تست باید تغییر جدی در خروجی دیده نشود. به عبارتی نباید variation در نمودار دیده شود و باید تقریبا پایدار باشد. مثلا در تست‌های واقعی برروی یک شاسی 4U-24 سوپرمیکرو این اعداد بین 0.94 تا 1 هستند. در صورت مشاهده ی پهنای باند کمتر از حد ذکر شده یا تغییرات چشمگیر در نمودار، این تست را Fail در نظر بگیرید و این مشکل مربوط به یکی از اتصالات یا کارت هایiSCSI خواهد بود.
