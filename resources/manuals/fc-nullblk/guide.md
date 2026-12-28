# تست کارت Fibre Channel با nullblk

## چکیده

این سند مراحل اجرای تست‌ کارت FC (تست Burn) را توضیح می‌دهد. این تست برای ارزیابی کارت‌هایی دارای یک یا دو یا چهار پورت از نوع 8 یا 16 یا 32 گیگا‌بایت طراحی شده است.  تمامی مراحل را به دقت مطالعه و اجرا کنید تا از صحت کارت اطمینان حاصل شود.

برای اطلاع از جزئیات این اسکریپت به [سند](http://confluence.hpds.ir/display/TGP/FC+Card+Burn+With+nullblk%3A+logic) مراجعه کنید.

## چند مورد در رابطه با اسکریپت

### لیست کارت‌های تست شده با اسکریپت nullblk

| Card Model | Bandwidth | Number of Ports |
| --- | --- | --- |
| HPE 82Q 8Gb 2-port PCIe Fibre Channel Host Bus Adapter: HPAJ764A | 8 Gbps | Dual Port |
| Marvell® QLogic Quad-port Enhanced 16GFC Fibre Channel Adapters : QLE2694L | 16Gbps | Quad Port |
| QLE2692 Dell Dual Port 16Gb FC to PCIe Gen3 x8 Adapter: QLE2692 | 16Gbps | Dual Port |

نکته: کارت‌ها از مدل‌های دیگر که 8Gbps یا 16Gbps هستند نیز به راحتی با اسکریپت فعلی قابل تست هستند ولی توصیه می شود که حتما دو تا کارت از همان مدل به تحقیق و توسعه تحویل داده شود که thresholdهای pass شدن تست دقیق‌تر مشخص شود.

### معماری اتصالات تست:

کارت های FC مورد استفاده شامل ۴ پورت است تمام پورت‌های متناظر به یکدیگر متصل می‌شوند.

برای کارت‌های ۲ پورت نحوه اتصال به همین صورت خواهد بود.

![شکل 3 — معماری اتصالات تست:](/api/documents/manual-assets/fc-nullblk/image3.png)

### زمان مورد نیاز برای اجرای تست

زمان مورد نیاز برای کارت های ۲ پورت و ۴ پورت به صورت زیر محاسبه می‌شود:

2-port : 15min * 2 (single_port_test) * 2 (Read & Wrrite) + 240min * 1 (dual_port_test) * 2 (Read & Wrrite) = 540min or 9' (total time)

4-port : 15min * 4 (single_port_test) * 2 (Read & Wrrite) + 15min * 2 (dual_port_test) * 2 (Read & Wrrite) + 240min *1 (quad_port_test)  * 2 (Read & Wrrite) = 660min or 11' (total time)

## پیش‌نیازها

### موارد لازم برای اجرای تست‌ها

در این تست از یک host و یک storage استفاده می‌گردد . مشخصات موردنیاز سامانه ها بصورت زیر است

| NODES | Chassis Type | Motherboard | Minimum Installed RAM | Number of CPUs | OS | FIO Version |
| --- | --- | --- | --- | --- | --- | --- |
| Host Server | no constraint | X10DRL-i | 128 GB | 2 | Ubuntu 22.04 LTS | FIO 3.7 or FIO 3.8 or FIO 3.28 |
| Storage Server | no constraint | X10DRL-i | 64 GB | 2 | SAB-OS-SE 4.3.4 | N/A |
| Storage Server | no constraint | X12DRL-i6 | 64 GB | 2 | Rocky <br>sab-os-se-v5.2.1rc1 | N/A |

تذکر: کارت مورد ارزیابی روی Storage نصب می‌شود همچنین کارتی که برروی HOST قرار دارد باید از قبل تست شده باشد و به عنوان کارت سالم استفاده گردد.

نکته: لازم بذکر است حداکثر یک کارت روی هر یک از نود ها می‌تواند نصب شود و برروی مادربوردهای X10 حتما از اسلات شماره 2 یا 3 استفاده شود. (برخی اسلاتها پهنای باند PCIe کارت را به شدت محدود می کنند و نتایج تست‌ها را غیرقابل قبول می کنند.)

![شکل 4 — موارد لازم برای اجرای تست‌ها](/api/documents/manual-assets/fc-nullblk/image4.png)

نکته: لازم بذکر است حداکثر یک کارت روی هر یک از نود ها می‌تواند نصب شود و برروی مادربوردهای X12 در صورت داشتن دو CPU محدودیتی از نظر شماره اسلات برای نصب وجود ندارد.

نکته: کارت‌های نصب شده روی هر دو نود باید یکسان (از یک مدل) باشند.

### پکیج‌هایی که باید در سمت host نصب شود

بعد از اتصال host به اینترنت با دستورات زیر پکیج‌های لازم را نصب کنید:

~~~
sudo apt update
sudo apt install openssh-server -y
sudo apt install openssh-client -y
sudo apt install fio -y
sudo apt install sshpass -y
sudo apt install tmux -y
sudo apt install vim -y
sudo apt install jq -y
sudo apt install -y python3 python3-pip
sudo apt install -y libsysfs2
sudo apt install -y lsscsi
 sudo pip3 install matplotlib
sudo pip3 install pandas
~~~

Code Block 1 Command

ماژول زیر نیز با دستور زیر نصب گردد:

![شکل 5 — پکیج‌هایی که باید در سمت host نصب شود](/api/documents/manual-assets/fc-nullblk/image5.png)

~~~
dpkg -i qconvergeconsolecli_3.2.1-3_amd64.deb
~~~

Code Block 2 Command

## نحوه اجرای تست

### قبل از اجرای تست

1. قبل از اجرای اسکریپت از اتصال کابل‌های FC با دستور زیر اطمینان حاصل نمایید. بعد از اجرای دستورات زیر عبارت online را باید مشاهده نمایید.

~~~
cat /sys/class/fc_host/*/port_state
~~~

Code Block 3 Command

2. مدل کارت خود را با دستور زیر بدست آورید:

~~~
cat /sys/class/fc_host/*/symbolic_name | awk -F' ' '{print $1}'
~~~

Code Block 4 Command

3. از نصب پکیج‌ها در سمت host اطمینان حاصل کنید.

4.حتما بررسی کنید که host و سرور همدیگر را بینند و ping بین آن‌ها برقرار باشد.

5. پوشه با نام nullblk موجود در [http://gitlab.hpds.ir/novin1/fc_card_burn/](http://gitlab.hpds.ir/novin1/fc_card_burn/-/tree/main?ref_type=heads) را در سمت host کپی کنید.

6. فایل موجود در مسیر زیر را اصلاح کنید:

~~~
<Path>/nullblk/script/config.sh
 
#!/bin/bash
STORAGE_IP=""
HOST_IP=""
STORAGE_PASSWORD=""
 
STORAGE_FC_MODEL=""
HOST_FC_MODEL=""
~~~

Code Block 5 Command

~~~
<Path>/nullblk/script/config.sh
 
#!/bin/bash
STORAGE_IP="172.27.62.74"
HOST_IP="172.27.62.48"
STORAGE_PASSWORD="<PASSWORD>"
 
STORAGE_FC_MODEL="QLE2692"
HOST_FC_MODEL="QLE2692"
~~~

Code Block 6 Example

### نحوه اجرا تست

~~~
# root access
sudo su
tmux
chmod +x <path>/nullblk/script/main.sh
<path>/nullblk/script/main.sh
~~~

Code Block 7 Command

### بررسی خروجی

لاگ کامل نتایج در مسیرهای زیر ذخیره می‌شود:

~~~
<path>/nullblk/logs/
<path>/nullblk/fio_result/
~~~

Code Block 8 Command

دو فایل اصلی در مسیر<path>/nullblk/logs/ و پوشه <path>/nullblk/fio_result/ برای بررسی لاگ‌ها وجود دارد. دو فایل اصلی خلاصه‌ای از نتایج را نشان می‌دهند و پوشه حاوی نتایج FIO است:

- فایل log.log: این فایل روند کلی تست‌ها را نشان می‌دهد:

~~~
<path>/nullblk/logs/log.log
~~~

Code Block 9 Command

حتی یک خطا در این فایل به معنی وجود مشکل است.

زمانی یک FC سالم است که سه خط زیر در انتهای فایل log.log ساخته شود.

~~~
2025-12-22 13:55:12 -Info: The test is passed. Please check /root/nullblk/logs/report.log for more information.
2025-12-22 13:55:17 -Info: Please check plots in /root/nullblk/fio_result.
2025-12-22 13:55:17 -Info: test completed.
~~~

Code Block 10 Command

تذکر: هر چیزی غیر از این سه خط به معنی عدم پاس شدن تست‌ها است.

به منظور مشاهده لاگ به صورت برخط از دستور زیر استفاده کنید:

~~~
tail -f <path>/nullblk/logs/log.log
~~~

Code Block 11 Command

2. فایل report.log: فایل شامل خلاصه نتایج تست‌های کارایی و دما است.

به منظور بررسی کارایی و دما و مقادیر آستانه به این فایل مراجعه کنید.

چند دقیقه (حدود 5 دقیقه) بعد از اجرا اسکریپت این فایل در دسترس است و می توانید با دستور زیر به صورت برخط محتوای آن را بررسی کنید:

~~~
tail -f <path>/nullblk/logs/report.log
~~~

Code Block 12 Command

3. در پوشه fio_result خروجی کامل نتایج اجرای fio به همراه نمودار آن‌ها قرار می‌گیرد. در صورت مشاهده خطا در روند انجام تست‌ها به منظور بررسی بیشتر می‌توان به این فایل مراجعه کرد. آدرس آن به صورت زیر قابل دسترسی است:

~~~
<path>/fio_result/*
~~~

Code Block 13 Command

### بعد از انجام تست

بعد از انجام تست یا متوقف شدن تست دستورات زیر را در سامانه بزنید:

~~~
system-cleaner.sh 
rmmod null_blk
~~~

Code Block 14 Command

گاها لازم است هاست ریست شود.

## نمونه فایل‌های خروجی

### فایل گزارش تست

نمونه از فایل گزارش log.log در زیر آمده است:

~~~
2025-12-22 12:23:44 -Info: Created directory= /root/nullblk/logs
2025-12-22 12:23:44 -Info: Created directory= /root/nullblk/fio_result
2025-12-22 12:23:44 -Info: Created directory= /root/nullblk/fio_result/single
2025-12-22 12:23:44 -Info: Created directory= /root/nullblk/fio_result/dual
2025-12-22 12:23:44 -Info: Created directory= /root/nullblk/fio_result/quad
2025-12-22 12:23:45 -Info: Host 172.27.62.74 is reachable (successful ping).
2025-12-22 12:23:45 -Info: Key-based SSH setup successful for root@172.27.62.74:2242.
2025-12-22 12:23:45 -Info: Host Server: The FC Model is HPAJ764A.
2025-12-22 12:23:47 -Info: Storage Server: The FC Model is HPAJ764A.
2025-12-22 12:23:47 -Info: Stoage and host have same FC (HPAJ764A).
2025-12-22 12:23:47 -Info: Host Server: Get FC host info.
2025-12-22 12:23:49 -Info: Host Server: Get FC storage info.
2025-12-22 12:23:49 -Host Server: host1 --> port=51:40:2e:c0:01:c6:54:38 state=Online speed=8
2025-12-22 12:23:49 -Host Server: host12 --> port=51:40:2e:c0:01:c6:54:3a state=Online speed=8
2025-12-22 12:23:49 -Storage Server: host0 --> port=51:40:2e:c0:01:c2:97:c4 state=Online speed=8
2025-12-22 12:23:49 -Storage Server: host12 --> port=51:40:2e:c0:01:c2:97:c6 state=Online speed=8
2025-12-22 12:23:49 -Pair Port: TARGET=51:40:2e:c0:01:c2:97:c4 INITIATOR=51:40:2e:c0:01:c6:54:38
2025-12-22 12:23:49 -Pair Port: TARGET=51:40:2e:c0:01:c2:97:c6 INITIATOR=51:40:2e:c0:01:c6:54:3a
2025-12-22 12:23:49 -Info: All host FC ports have matching storage FC ports (back-to-back).
2025-12-22 12:23:50 -Info: create 2 null blocks (size=100, submit_queues=32, hw_queue_depth=128).
2025-12-22 12:23:55 -Info: create acc soup to nuts (acc_name=host1, target=51:40:2e:c0:01:c2:97:c4, initiator=51:40:2e:c0:01:c6:54:38).
2025-12-22 12:23:58 -Info: create acc soup to nuts (acc_name=host12, target=51:40:2e:c0:01:c2:97:c6, initiator=51:40:2e:c0:01:c6:54:3a).
2025-12-22 12:24:01 -Info: add lun to acc soup to nuts (device=nullb0, acc_name=host1, target=51:40:2e:c0:01:c2:97:c4).
2025-12-22 12:24:04 -Info: add lun to acc soup to nuts (device=nullb1, acc_name=host12, target=51:40:2e:c0:01:c2:97:c6).
2025-12-22 12:24:35 -Info: Host Server: find /dev/sdd presented by 51:40:2e:c0:01:c2:97:c4.
2025-12-22 12:24:35 -Info: Host Server: find /dev/sde presented by 51:40:2e:c0:01:c2:97:c6.
2025-12-22 12:24:35 -Info: Running individual test port...
2025-12-22 12:24:38 -Info: Running a sequential write fio test on sdd...
2025-12-22 12:39:39 -Info: sequential_write fio tests were run
2025-12-22 12:39:39 -Info: Running a sequential read fio test on sdd...
2025-12-22 12:54:39 -Info: sequential_read fio tests were run
2025-12-22 12:54:48 -Info: Running a sequential write fio test on sde...
2025-12-22 13:09:49 -Info: sequential_write fio tests were run
2025-12-22 13:09:49 -Info: Running a sequential read fio test on sde...
2025-12-22 13:24:50 -Info: sequential_read fio tests were run
2025-12-22 13:24:56 -Info: Running dual test port...
2025-12-22 13:25:01 -Info: Running a sequential write fio test on sdd...
2025-12-22 13:25:01 -Info: Running a sequential write fio test on sde...
2025-12-22 13:40:02 -Info: sequential_write fio tests were run
2025-12-22 13:40:02 -Info: Running a sequential read fio test on sdd...
2025-12-22 13:40:02 -Info: Running a sequential read fio test on sde...
2025-12-22 13:55:03 -Info: sequential_read fio tests were run
2025-12-22 13:55:12 -Info: Running quad test port...
2025-12-22 13:55:12 -Info: The test is passed. Please check /root/nullblk/logs/report.log for more information.
2025-12-22 13:55:17 -Info: Please check plots in /root/nullblk/fio_result.
2025-12-22 13:55:17 -Info: test completed.
~~~

نمونه از فایل گزارش report.log در زیر آمده است:

~~~
############################## Fiber channel card (HBA) test report ##############################
FC Model=HPAJ764A
**********************************************************************************************
************************************** single port test **************************************
**********************************************************************************************
----------------------------------
51:40:2e:c0:01:c2:97:c4
Temperature Threshold=60
Bandwidth Threshold(MiB)=750
sequential read bandwidth: 785 MiB/S Passed
sequential write bandwidth: 785 MiB/S Passed
Read bandwidth has no fluctuation (All BWs are bigger than 614400 (kib/s), Passed
Write bandwidth has no fluctuation (All BWs are bigger than 614400 (kib/s), Passed
FC temperature before: is not available
FC temperature after: is not available
Test Result: Passed
----------------------------------
51:40:2e:c0:01:c2:97:c6
Temperature Threshold=60
Bandwidth Threshold(MiB)=750
sequential read bandwidth: 785 MiB/S Passed
sequential write bandwidth: 785 MiB/S Passed
Read bandwidth has no fluctuation (All BWs are bigger than 614400 (kib/s), Passed
Write bandwidth has no fluctuation (All BWs are bigger than 614400 (kib/s), Passed
FC temperature before: is not available
FC temperature after: is not available
Test Result: Passed
----------------------------------
Result of testing each port individually: Passed
 
 
**********************************************************************************************
*************************************** Dual port test ***************************************
**********************************************************************************************
-------------------------------------------------------------------------------------
Checking two ports: 51:40:2e:c0:01:c2:97:c4 and 51:40:2e:c0:01:c2:97:c6
----------------------------------
51:40:2e:c0:01:c2:97:c4
Temperature Threshold=60
Bandwidth Threshold(MiB)=750
sequential read bandwidth: 785 MiB/S Passed
sequential write bandwidth: 785 MiB/S Passed
Read bandwidth has no fluctuation (All BWs are bigger than 614400 (kib/s), Passed
Write bandwidth has no fluctuation (All BWs are bigger than 614400 (kib/s), Passed
FC temperature before: is not available
FC temperature after: is not available
Test Result: Passed
----------------------------------
51:40:2e:c0:01:c2:97:c6
Temperature Threshold=60
Bandwidth Threshold(MiB)=750
sequential read bandwidth: 785 MiB/S Passed
sequential write bandwidth: 785 MiB/S Passed
Read bandwidth has no fluctuation (All BWs are bigger than 614400 (kib/s), Passed
Write bandwidth has no fluctuation (All BWs are bigger than 614400 (kib/s), Passed
FC temperature before: is not available
FC temperature after: is not available
Test Result: Passed
----------------------------------
Two Ports 51:40:2e:c0:01:c2:97:c4 and 51:40:2e:c0:01:c2:97:c6
Test Result: Passed
----------------------------------
Result of testing each port in twos: Passed
 
 
**********************************************************************************************
*************************************** Quad port test ***************************************
**********************************************************************************************
----------------------------------
Result of testing each port in fours: Passed
 
 
**********************************************************************************************
************************************** Summary  of Tests *************************************
**********************************************************************************************
Number of Total tests = 3
Number of Passed tests = 3
Number of Failed tests = 0
FC Card status: Healthy
~~~

### نمونه نمودار

#### نمونه کارت سالم دو پورت 8Gbps

| Test Type | Read | Write |
| --- | --- | --- |
| Single Port Test | ![شکل 6 — نمونه کارت سالم دو پورت 8Gbps](/api/documents/manual-assets/fc-nullblk/image6.png) | ![شکل 7 — نمونه کارت سالم دو پورت 8Gbps](/api/documents/manual-assets/fc-nullblk/image7.png) |
| Dual Port Test | ![شکل 8 — نمونه کارت سالم دو پورت 8Gbps](/api/documents/manual-assets/fc-nullblk/image8.png) | ![شکل 9 — نمونه کارت سالم دو پورت 8Gbps](/api/documents/manual-assets/fc-nullblk/image9.png) |
