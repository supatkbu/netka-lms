# แก้ปัญหา Container Crash Loop — ทำตามลำดับนี้ทีละขั้น

## ขั้นตอน 1: เก็บหลักฐานและแยกเฉพาะ service ที่มีปัญหา

> **Safety override (2026-08-21): never use `docker compose down -v` for
> troubleshooting.** It deletes every Compose-managed data volume, including
> Moodle, reporting, vector, Keycloak, MinIO, and retained Redis data. Use the targeted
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
docker compose up -d keycloak minio

# Optional semantic discussion matching
docker compose --profile optional up -d vector-db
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

## Backend crash loop: `Cannot find module '/app/dist/migrations/preflight.js'`

**อาการ:** `netka-backend` และ/หรือ `netka-schema-baseline-preflight` ขึ้น
`Exited (1)` ทันทีตอน boot ด้วย error
`Error: Cannot find module '/app/dist/migrations/preflight.js'` (มาจาก
`npm run start:prod` → `npm run deploy:preflight` → `node dist/migrations/preflight.js --static`).
เคยเกิดขึ้นเป็น side effect ของการ rebuild service อื่น (เช่น
`docker compose up -d --build frontend`) ที่ทำให้ Compose recreate backend
ไปด้วย โดยใช้ image เก่าที่ build ผิด

**สาเหตุที่แท้จริง (2026-08-25):** ไม่ใช่ปัญหา Dockerfile copy step หรือ
`.dockerignore` — TypeScript compile เองเพี้ยน โครงสร้างของ `dist/` ที่ผิด
คือมีการ nest ซ้อนเป็น `dist/src/migrations/preflight.js` แทนที่จะเป็น
`dist/migrations/preflight.js` ตามที่ `package.json` scripts (`deploy:preflight`,
`migration:preflight:prod`) คาดหวัง สาเหตุคือ `backend/tsconfig.build.json`
ไม่เคยกำหนด `compilerOptions.rootDir` แบบ explicit มาก่อน — เมื่อมีไฟล์ `.ts`
ค้างอยู่นอก `src/` (พบไฟล์ debug/smoke-test เก่าที่ถูกย้ายไปไว้ใน
`backend/_to_delete/smoke_certs.ts` แต่ไม่เคยลบจริง และ import จาก
`./src/...` ซึ่งเป็น relative path ที่บอกว่ามันถูกเขียนตอนอยู่นอก `src/`)
TypeScript จะ infer `rootDir` เป็น common ancestor ของไฟล์ input ทั้งหมด
เพดานที่ขยายไปครอบ `backend/` ทั้งโฟลเดอร์ ทำให้ output ของทุกไฟล์ใต้ `src/`
ถูกเก็บใต้ `dist/src/**` แทนที่จะเป็น `dist/**` ตรงๆ — เกิดแบบเงียบ (build
exit 0 ไม่มี error) จนกว่า runtime จะหาไฟล์ตาม path ที่ scripts คาดไว้ไม่เจอ

**วิธีเช็คว่าใช่เคสนี้:**
```powershell
docker run --rm netka-lms-backend:local ls /app/dist/src   # ถ้าเจอ = ใช่เคสนี้ (ควรไม่มี dist/src เลย)
docker logs netka-backend --tail 50 | Select-String "Cannot find module.*dist/migrations"
```

**วิธีแก้ที่ทำจริง:**
1. เพิ่ม `"compilerOptions": { "rootDir": "src" }` ใน `backend/tsconfig.build.json`
   — บังคับให้ tsc ปฏิเสธ (error TS6059) ทันทีถ้ามีไฟล์ `.ts` หลุดออกนอก `src/`
   แทนที่จะ silently เปลี่ยนโครงสร้าง output แบบเงียบๆ อีกในอนาคต
2. แก้ `exclude` ให้ตัดทั้งโฟลเดอร์ `_to_delete` ออก (`"_to_delete"` เป็น
   directory-relative-path, ไม่ใช่ `"smoke_certs.ts"` เฉยๆ ซึ่งจะ match แค่ไฟล์
   ชื่อนั้นที่อยู่ที่ root ของ `backend/` เท่านั้น ไม่ครอบไฟล์ที่อยู่ใต้
   subdirectory)
3. `docker compose build backend` (rebuild image `netka-lms-backend:local`
   ใหม่ — ใช้ image เดียวกันทั้ง `backend` และ `schema-baseline-preflight`
   service) แล้ว `docker compose up -d schema-baseline-preflight backend`

**หมายเหตุ:** `backend/_to_delete/smoke_certs.ts` (พร้อมไฟล์ compiled คู่กัน
`.js`/`.d.ts`/`.js.map`) ยังไม่ได้ถูกลบจริง แค่ไม่ถูก compile เข้า `dist/`
แล้วเพราะ exclude แล้ว — ถ้าจะลบไฟล์นี้ทิ้งจริงต้องให้เจ้าของโค้ดยืนยันก่อน
ไม่ใช่การตัดสินใจของ incident-response pass นี้

## "Fixed" a live DB row but it's still broken days later — you may have written to the WRONG database

**อาการ:** session ก่อนหน้ารายงานว่า `UPDATE`/แก้ข้อมูลใน "live DB" สำเร็จ
แล้ว พร้อม verify read-back ผ่านหมดทุกจุด แต่พอ session อื่น query ข้อมูล
จริงบน production ใหม่ กลับเจอค่าเดิม (ที่ยังพัง) เหมือนไม่เคยแก้เลย —
ดูเหมือน "revert"/"ถูก clobber ซ้ำ" ทั้งที่ไม่มี cron/scheduled job ใดๆ
เกี่ยวข้อง (ตัวอย่างจริง: `quizzes.correctIndex` fix เมื่อ 2026-08-31 สำหรับ
courseId 76/81/82/83 — ดู `D:\LMS\lesson\NDPP\_staging\PIPELINE_NOTES.md`
หัวข้อ 2026-09-08 "Anomaly 2 root-caused" สำหรับรายละเอียดเต็ม)

**สาเหตุที่แท้จริง (ยืนยันแล้ว 2026-09-08):** เครื่อง dev เครื่องนี้เอง
รัน Docker Desktop stack ของตัวเอง ที่มี container ชื่อ **`netka-reporting-db`
(ขีดกลาง)** อยู่คู่ขนานกับ production Swarm จริงที่มี service ชื่อ
**`netka_reporting-db` (ขีดล่าง, prefix จากชื่อ stack `netka_`)** บนโหนด
`nks-lms-data` (10.1.1.182) — สองชื่อนี้คล้ายกันมากจนสับสนได้ง่าย ถ้ารัน
`docker exec netka-reporting-db psql ...` ตรงๆ บนเครื่อง dev นี้ (ไม่ผ่าน
`ssh nks-lms-data`) จะแก้ข้อมูลใน **dev DB ของตัวเอง** เท่านั้น ไม่แตะ
production เลยแม้แต่นิดเดียว — แต่การ verify read-back ในเซสชันนั้นจะ
"ผ่าน" ปกติทุกอย่าง เพราะอ่านจาก target เดียวกับที่เขียน (dev DB) ทำให้
ดูเหมือนสำเร็จสมบูรณ์ ทั้งที่ production ยังพังเหมือนเดิมทุกประการ

**วิธีเช็คว่าใช่เคสนี้:**
```powershell
docker ps --format "{{.Names}}"   # ถ้าเห็น netka-reporting-db (ขีดกลาง) รันอยู่บนเครื่องนี้ = มี dev DB คู่ขนานจริง
```
```bash
# เทียบ SHA256 ของค่าที่สงสัยระหว่าง dev DB (เครื่องนี้) กับ prod DB (Swarm จริง)
docker exec netka-reporting-db psql -U lms -d lms_reporting -t -A -c "SELECT <column> FROM <table> WHERE <id>;" | sha256sum
ssh nks-lms-data "docker exec \$(docker ps --filter name=netka_reporting-db -q | head -1) psql -U lms -d lms_reporting -t -A -c \"SELECT <column> FROM <table> WHERE <id>;\"" | sha256sum
# ถ้า dev DB ตรงกับค่าที่ "ควรจะแก้แล้ว" แต่ prod DB ตรงกับค่าเดิม (พัง) = ยืนยันเคสนี้
```

**วิธีแก้:**
1. **`production`/`live DB` ทุกครั้งต้องแปลว่า `ssh nks-lms-data` (หรือหนึ่งใน
   5 โหนด Swarm ที่ตั้งชื่อไว้: `nks-lms-proxy`/`nks-lms-app`/`nks-lms-data`/
   `nks-lms-ops`/`nks-lms-staging`) แล้ว `docker exec` เข้า container บน
   Swarm นั้นเท่านั้น — ไม่ใช่ `docker exec` ตรงบนเครื่อง dev นี้เด็ดขาด**
   แม้ชื่อ container จะคล้ายกันจนดูเหมือนใช่ก็ตาม
2. ยืนยัน target ก่อนเขียนทุกครั้งด้วย `docker service ls` บน
   `nks-lms-proxy` (ต้องเห็น service เช่น `netka_backend`/
   `netka_reporting-db` แบบ `N/N` — ถ้าไม่เห็นแปลว่ายังไม่ได้ต่อเข้า Swarm จริง)
3. เขียนซ้ำด้วย method เดียวกัน (เช่น mechanical choice-permutation fix)
   แต่คราวนี้ผ่าน `scp` ไฟล์ SQL ไป `nks-lms-data` → `docker cp` เข้า
   container บน Swarm จริง → `docker exec ... psql -f <file>` แล้ว
   SELECT-back ยืนยันจาก Swarm เดียวกันนั้นเท่านั้น (อย่า verify จากเครื่อง
   dev นี้ เพราะจะเจอแค่ dev DB ของตัวเองอีกเหมือนเดิม)

## Quiz gate permanently locked for courses with a trailing Quiz-type Lesson (fixed 2026-09-08, production)

**อาการ:** เรียนจบทุก Lesson ในบทแล้ว (มี `lesson_progress` ครบ) แต่ปุ่ม
"ทำเครื่องหมายว่าจบบทนี้" / แบบทดสอบท้ายรายวิชา ("แบบทดสอบท้ายรายวิชา")
ไม่ปรากฏ — ระบบค้างที่ "แบบทดสอบท้ายรายวิชายังไม่ปรากฏ" ตลอดไป ไม่ว่าจะ
เรียนซ้ำหรือรีเฟรชกี่ครั้งก็ตาม. เกิดกับรายวิชาที่มีโครงสร้าง 1 Chapter ที่
ลงท้ายด้วย Lesson ประเภท `"Quiz"` ต่อจาก Lesson การเรียนจริง (พบใน courseId
72/76/77/78 — ตระกูล "Privacy/PDPA foundation" ที่มี pattern "N บทเรียนจริง
+ 1 Lesson ประเภท Quiz ปิดท้าย").

**สาเหตุที่แท้จริง:** `ContentService.markChapterComplete` (backend) เรียก
`listLessons(chapterId)` แบบไม่กรอง แล้วเช็คว่าทุก lesson (รวม Lesson
ประเภท `"Quiz"` ที่ปิดท้ายบท) มี `LessonProgress` row — แต่ Lesson ประเภท
Quiz โดยดีไซน์ไม่เคยได้ `LessonProgress` ของตัวเอง (มันคือ gateway ไปสอบ
ไม่ใช่ prerequisite ของตัวเอง) ทำให้ `markChapterComplete` throw
`BadRequestException` ทุกครั้ง ไม่เคยเขียน `chapter_progress` row ได้เลย —
และ `areAllChaptersComplete` (ที่ `quiz.service.ts`'s `isLessonGateOpen`
เรียกเมื่อ `quiz.requireLessonComplete===true` หรือ `examType==="Post-test"`)
อ่านจาก `chapter_progress` table เดียวกันนี้ ก็เลยเป็น `false` ถาวร แม้ผู้
เรียนจะเรียนจบจริงครบทุกบทเรียนแล้วก็ตาม. ฝั่ง frontend (compiled chunk
`app_(app)_learning_[id]_page_tsx_*.js`) มี gate ตัวเดียวกันซ้ำอีกชั้น
(`bD`/`bI` ในเวอร์ชัน minified) ที่อ้างอิง chapter-level completion แบบ
เดียวกัน จึงพังคู่กันทั้งสองชั้น.

**วิธีเช็คว่าใช่เคสนี้:**
```sql
-- บน nks-lms-data: เช็คว่า Lesson สุดท้ายของ chapter เป็น type Quiz
SELECT "order", "type", title FROM lessons WHERE "chapterId"='<chapterId>' ORDER BY "order";
-- เช็คว่า chapter_progress ไม่เคยมี row เลยสำหรับ courseId นี้ ทั้งที่มีคนเรียนจบแล้ว
SELECT COUNT(*) FROM chapter_progress WHERE "courseId"='<courseId>';
```
ถ้า Lesson ตัวสุดท้าย (order สูงสุด) เป็น `type='Quiz'` และ
`chapter_progress` มี 0 rows ทั้งที่ `lesson_progress` มีครบทุก Lesson
(ไม่นับ Quiz) สำหรับบางคน — ยืนยันเคสนี้.

**วิธีแก้ (deploy แล้วบน production 2026-09-08):**
1. Backend `content.service.ts`: `markChapterComplete` และ
   `areAllChaptersComplete` ต้อง filter `lesson.type !== "Quiz"` ออกก่อน
   เช็ค completion — `areAllChaptersComplete` ควรอ่านจาก `LessonProgress`
   โดยตรง (ไม่ผ่าน `chapter_progress` table) เพื่อไม่ให้ deadlock กับ
   Lesson ประเภท Quiz ที่ไม่เคยมี progress row ของตัวเอง.
2. Frontend compiled chunk: gate ที่โชว์/ซ่อนแบบทดสอบท้ายรายวิชา ต้อง
   filter Lesson ประเภท Quiz ออกก่อนเช็ค completion เหมือนกัน (ดู
   `LegacyLearningView.tsx`'s `quizPrerequisitesComplete` ในเครื่อง local
   สำหรับ semantics ที่ถูกต้อง — `allLessons.filter(l => l.type !== "Quiz")
   .every(l => completedLessonIds.includes(l.lessonId))`).
3. Verify ด้วยการรัน `areAllChaptersComplete` จริงกับ production data ตรงๆ
   (ไม่ใช่แค่ดู code แล้วเดา) — เทียบ user ที่เรียนจบครบ (ต้องได้ `true`)
   กับ user ที่เรียนไม่ครบ (ต้องยังได้ `false`).

**ยังไม่ได้ทำ (residual risk):** courseId 76/77/78 มีโครงสร้างเดียวกัน
(น่าจะได้รับประโยชน์จาก fix เดียวกันนี้โดยอัตโนมัติเพราะแก้ที่ backend
ส่วนกลาง) แต่ยังไม่ได้ click-test ทีละคอร์สแยกจาก courseId 72 โดยตรง.

**บั๊กที่สอง — แก้แล้วเช่นกัน (2026-09-08, production, image
`netka-lms-frontend:video-percent-fix-20260908`):** ไม่ใช่ตัวบล็อกหลักของ
courseId 72 เพราะ `requireLessonComplete=true` ทำให้ chapter-deadlock
ข้างต้นเป็นตัวบล็อกหลักอยู่แล้ว แต่มีผลกับ courseId 76/77/78 ที่
`requireLessonComplete=false`: `completedLessonIds` ฝั่ง frontend เดิม
อัปเดตเฉพาะผ่าน `currentTime/video.duration` ตอน `timeupdate` event
เท่านั้น ซึ่งจาก video/audio/container duration mismatch เล็กน้อย
(~0.04-0.05s ยืนยันด้วย `ffprobe`) ทำให้ไม่ถึง 100% จริงจากการเล่นวิดีโอ
ตามปกติ — ต้องรีเฟรชหน้าถึงจะนับว่าเรียนจบ (server-side `lesson_progress`
ถูกต้องอยู่แล้ว มีแค่ client state `completedLessonIds` ที่ไม่อัปเดต).
`onEnded` ของ `<video>` (ในบิลด์ที่ deploy อยู่ตอนนี้ ใช้ handler ร่วมกับ
`onPause` คือ `sx`) เดิมเรียกแค่ `sr`/`recordWatchProgress` (อัปเดต
`watchProgress.watchPercent` สำหรับปุ่ม "บทเรียนถัดไป" เท่านั้น) ไม่เคย
เรียก `tJ`/`updateLessonProgress` (ตัวที่ append เข้า `completedLessonIds`)
เลย — patch เพิ่มเงื่อนไข `e.type==="ended"` ใน `sx` ให้เรียก `tJ` ด้วย
เมื่อ position (ค่าเดียวกับที่ `sr` ใช้อยู่แล้ว ผ่าน anti-bypass clamp
`se()`) ถึง 100% เช่นกัน — ผลคือ local repo และ production ตรงกันแล้วใน
เชิง semantics (คนละ variable name เพราะ build ต่างช่วงเวลา แต่ logic
เดียวกัน). Verify: `node --check` ผ่าน, container healthy, `curl` ทั้ง
`/` และ `/learning/72` ตอบ 307 ปกติไม่มี 500, grep ยืนยัน patch อยู่จริงใน
compiled chunk ที่ deploy. Local repo reference:
`frontend/components/learning/LegacyLearningView.tsx` บรรทัดประมาณ
1022-1060 (comment block 2026-09-08) — logic เดียวกัน คนละ build.

**ยังไม่ได้ click-test ผ่านเบราว์เซอร์จริงสำหรับทั้งสองบั๊ก** — verify ทำ
ผ่าน code/data-level evidence เท่านั้น รอ user คอนเฟิร์มจากการ login
ทดสอบจริง.
