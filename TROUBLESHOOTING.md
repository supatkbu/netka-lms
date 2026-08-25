# แก้ปัญหา Container Crash Loop — ทำตามลำดับนี้ทีละขั้น

## ขั้นตอน 1: เก็บหลักฐานและแยกเฉพาะ service ที่มีปัญหา

> **Safety override (2026-08-21): never use `docker compose down -v` for
> troubleshooting.** It deletes every Compose-managed data volume, including
> Moodle, reporting, vector, Keycloak, MinIO, and Redis data. Use the targeted
> procedure below.

First collect evidence and isolate only the failed service:

```powershell
docker compose ps -a
docker compose logs --tail=200 <service>
docker compose stop <service>
docker compose rm <service>
```

Recreate only that service after its configuration and dependencies are checked:

```powershell
docker compose up -d <service>
```

Before any data-volume recovery, run `scripts\backup-daily.ps1`, confirm the new
dated backup contains non-empty dumps, and follow `docs\restore-runbook.md` in an
isolated container. Volume deletion is a separately approved destructive change,
must name exactly one inspected volume (`docker volume inspect <exact-name>`),
and is never a generic crash-loop fix. If a backup or restore rehearsal cannot be
verified, stop and escalate; do not initialize an empty replacement database.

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
docker compose up -d reporting-db
```
Do not start `backend` or `frontend` while migration preflight reports
`BASELINE_REQUIRED` or `PENDING_MIGRATIONS`. Resolve the reviewed baseline or
pending migration through the normal backup/QC/release workflow first.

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

**อัปเดต 2026-08-17 — ยังติดปัญหาสิทธิ์, ยังไม่ได้ลงทะเบียนจริง:** ลองรัน `scripts\register-backup-task.ps1`
(ได้รับ confirm จากมนุษย์แล้ว) แต่ `Register-ScheduledTask` ให้ error `Access is denied` (HRESULT 0x80070005)
— ทดสอบแล้วว่าไม่ใช่ปัญหาสคริปต์ผิด: ลองทั้ง `Register-ScheduledTask`, `Set-ScheduledTask`, และตรง COM API
(`Schedule.Service` → `RegisterTaskDefinition` ด้วย `TASK_LOGON_S4U`) ก็ Access Denied เหมือนกันหมด บัญชี
Windows ปัจจุบัน (`nks\Supat`) ไม่ได้อยู่ใน local Administrators group เลย — การสร้าง scheduled task แบบ
**S4U** (ไม่เก็บ password, รันได้แม้ไม่ได้ login) ต้องมีสิทธิ์ Administrator เสมอ ไม่ว่าจะเรียกผ่าน API ไหนก็ตาม
(ทดสอบแล้วว่า `schtasks.exe` สร้าง task แบบ **Interactive-only** ได้โดยไม่ต้องมีสิทธิ์ admin — แต่นั่นไม่ตรงกับ
requirement ที่ต้องรันตอนไม่มีใคร login เลยตอนเที่ยงคืน จึงไม่ใช่ทางเลือกที่ใช้ได้จริง)

**ต้องทำโดยมนุษย์ที่มีสิทธิ์ Administrator:** เปิด PowerShell **"Run as Administrator"** แล้วรัน
`D:\LMS\lms-project\scripts\register-backup-task.ps1` เอง (สคริปต์แก้ไว้แล้วเมื่อ 2026-08-17 ให้ผูก
`scripts\backup-mirror-offhost.ps1` เป็น action ที่สองต่อจาก `backup-daily.ps1` ในรอบเดียวกันด้วย — ดู
`docs/restore-runbook.md` และ comment ในสคริปต์เอง) จากนั้นยืนยันด้วย
`Get-ScheduledTask -TaskName NetkaAcademy-DailyBackup` ว่าเป็น `Ready`
