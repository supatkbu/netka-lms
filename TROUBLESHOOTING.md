# แก้ปัญหา Container Crash Loop — ทำตามลำดับนี้ทีละขั้น

## ขั้นตอน 1: ปิดและลบทุกอย่างให้สะอาด (รวม Volume ที่อาจเสียหาย)

```powershell
docker compose down -v
```

`-v` จะลบ volume ข้อมูลทั้งหมดของโปรเจกต์นี้ด้วย (Moodle/MariaDB/Postgres ที่เคยพยายามสร้างไปตอน error หลายรอบก่อนหน้า) — ไม่กระทบ container อื่นที่ไม่เกี่ยวกับโปรเจกต์นี้ (เช่น n8n ที่เห็นในภาพจะไม่หาย)

## ขั้นตอน 2: เช็คว่า RAM เครื่องพอไหม

เปิด Task Manager (Ctrl+Shift+Esc) แท็บ Performance ดู Memory — ถ้าใช้ไปแล้ว 70-80% ก่อนรัน Docker เลย ให้ปิดโปรแกรมอื่นที่ไม่จำเป็นก่อน (โดยเฉพาะถ้า RAM เครื่อง 8GB) รวมถึงพิจารณาปิด n8n ชั่วคราวระหว่างทดสอบ:
```powershell
docker stop <container_id_ของ_n8n>
```

## ขั้นตอน 3: รันใหม่ แต่ทยอยเปิดทีละกลุ่ม (ไม่เปิดพร้อมกันหมด)

แทนที่จะรันทุกอย่างพร้อมกัน (เสี่ยง RAM ไม่พอ) ให้เปิดเฉพาะส่วนที่จำเป็นก่อน:

```powershell
docker compose up -d moodle-db moodle
```
รอ 1-2 นาที เช็คสถานะ:
```powershell
docker compose ps
```
ถ้า `moodle-db` และ `moodle` ขึ้น "Up" ทั้งคู่ (ไม่ Exited) ค่อยเปิดส่วนถัดไป:

```powershell
docker compose up -d reporting-db backend frontend
```
เช็คสถานะอีกครั้ง แล้วค่อยเปิดที่เหลือ:
```powershell
docker compose up -d keycloak minio redis vector-db
```

## ขั้นตอน 4: ถ้ายัง Exited อยู่ — ดู log ของตัวที่พังเจาะจง

```powershell
docker compose logs moodle-db
docker compose logs reporting-db
docker compose logs vector-db
```
มองหาบรรทัดที่ขึ้นต้นด้วย `ERROR` หรือ `FATAL` — copy ข้อความนั้นมาถามได้เลย (สำคัญกว่าภาพ `docker compose ps` เพราะบอกสาเหตุจริง)

## ขั้นตอนสุดท้าย: ตรวจสอบทั้งระบบพร้อมกัน

เมื่อทุกอย่าง Up ครบแล้ว:
```powershell
docker compose ps
```
ทุกแถวควรขึ้น "Up" ไม่มี "Exited" เลย จากนั้นเปิด http://localhost:8080 (Moodle), http://localhost:3000 (Frontend) ตามปกติ

## Backup ไม่ขยับ (backup.log ค้างวันเก่า)

**อาการ:** `D:\LMS\backups\backup.log` ไม่มี entry ใหม่มาหลายวัน ทั้งที่ `SYSTEM_HARDENING_PLAN.md` บอกว่า backup "ทำแล้ว"

**สาเหตุที่เจอจริง (2026-08-14):** ตัวสคริปต์ `scripts/backup-daily.ps1` เองใช้งานได้ปกติ (รันมือแล้วสำเร็จ)
แต่ไม่มี Windows Task Scheduler job ที่เรียกมันเลย — comment ในสคริปต์อ้างถึง `scripts/register-backup-task.ps1`
ว่าเป็นตัวลงทะเบียน task แต่ไฟล์นั้นไม่เคยถูกสร้างจริง เช็คด้วย `Get-ScheduledTask` แล้วไม่เจอ task
ที่เกี่ยวกับ backup/Netka/LMS เลยสักตัว บรรทัดที่เคยสำเร็จใน log ก่อนหน้าเป็นการรันมือทั้งหมด

**วิธีเช็ค:**
```powershell
Get-Content D:\LMS\backups\backup.log -Tail 20
Get-ScheduledTask | Where-Object { $_.TaskName -like '*ackup*' -or $_.TaskName -like '*etka*' }
```

**วิธีแก้:**
1. รันมือดูก่อนว่าสคริปต์เองยังทำงานได้ไหม (เช็ค credential ใน `.secrets/moodle-db.env`,
   ชื่อ container ตรงกับ `docker compose ps` จริงไหม, พื้นที่ดิสก์พอไหม):
   `powershell -File scripts\backup-daily.ps1`
2. ถ้าสคริปต์รันผ่านแต่ log ไม่เคยขยับเอง แปลว่า scheduler หาย — รัน
   `scripts\register-backup-task.ps1` (สร้าง/แทนที่ Scheduled Task ชื่อ `NetkaAcademy-DailyBackup`
   รันทุกคืน 00:05 ด้วย LogonType S4U ไม่ต้องเก็บ password ของ user) **ต้องขอ confirm จากมนุษย์ก่อน
   เพราะเป็นการสร้าง unattended automation ที่รันต่อเนื่องระยะยาว**
3. ยืนยันด้วย `Get-ScheduledTask -TaskName NetkaAcademy-DailyBackup` และรอดูรอบถัดไปที่ 00:05
   ว่ามี entry ใหม่ใน `backup.log` จริง
