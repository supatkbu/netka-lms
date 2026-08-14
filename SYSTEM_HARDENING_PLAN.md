# แผนแก้ไขจุดอ่อนของระบบ (Technical/Security/Reliability)

**วันที่จัดทำ:** 2026-08-04
**ผู้จัดทำ:** Claude Code
**สืบเนื่องจาก:** การวิเคราะห์จุดอ่อนเชิงเทคนิค/ความปลอดภัย/สถาปัตยกรรม (ตรวจโค้ดจริง ไม่ใช่คาดเดา)
**คู่กับเอกสาร:** `EMPLOYEE_DEVELOPMENT_ROADMAP.md` (แก้เรื่องเนื้อหา/การบังคับเรียน) — เอกสารนี้แก้คนละมุม คือความ
**เสถียร/ปลอดภัย/ดูแลรักษาได้** ของตัวระบบเอง ทำคู่ขนานกันได้ ไม่บล็อกกัน

---

## หลักการเรียงลำดับ

เรียงตาม **"ถ้าไม่รีบทำ แล้วเกิดเหตุ จะเสียหายแค่ไหน"** ก่อน ไม่ใช่เรียงตามง่าย-ยาก ของที่แก้ยากแต่ถ้าพังจะพังหนัก
(ข้อ 1-2) ต้องมาก่อนของที่แก้ง่ายแต่พังแล้วไม่ร้ายแรง

---

## ข้อ 1 — ทำให้ Keycloak security settings เป็น Infrastructure-as-Code (🔴 ด่วนที่สุด)

**ปัญหา:** ตอนนี้ตั้งค่าผ่านคลิกในหน้า Admin Console เท่านั้น ถ้า volume `keycloak_data` ถูกสร้างใหม่ (เช่นตอนแก้ปัญหา
container crash loop ตาม `TROUBLESHOOTING.md` ที่สั่ง `docker compose down -v`) ทุกการตั้งค่าความปลอดภัยจะย้อนกลับไป
เป็นค่า default แบบเงียบๆ

**ขั้นตอนแก้:**
1. Export realm `netka-academy` ปัจจุบันเป็น JSON: `docker exec netka-keycloak /opt/keycloak/bin/kcadm.sh get realms/netka-academy > keycloak/realm-export.json`
2. Commit ไฟล์นี้เข้า git (เป็น source of truth แทนการคลิกจำ)
3. เพิ่ม step ใน `docker-compose.yml` หรือสคริปต์ startup ให้ import realm นี้อัตโนมัติทุกครั้งที่ volume ว่างเปล่า
   (ใช้ Keycloak's `--import-realm` flag ตอน container start ได้เลย ไม่ต้องเขียน script เอง)
4. รวม `scripts/keycloak-hardening.sh` เข้าไปเป็นส่วนหนึ่งของขั้นตอน provisioning นี้ ไม่ใช่สคริปต์ที่ต้องจำมารันเอง
5. ทำ MFA สำหรับ admin ให้เสร็จ (ตามที่ script เขียนกำกับไว้ว่ายังไม่ได้ทำ — ดู `docs-keycloak-setup.md` ส่วน "MFA for admin")

**เกณฑ์ผ่าน:** รัน `docker compose down -v && docker compose up -d` แล้วเช็คว่า brute-force protection + forgot-password
ยัง enabled อยู่โดยไม่ต้องรัน script เพิ่มเอง

---

## ข้อ 2 — ตั้งระบบสำรองข้อมูลอัตโนมัติ (🔴 ด่วนที่สุด)

**ปัญหา:** พึ่ง Docker named volume อย่างเดียว ไม่มี backup แยกออกจากเครื่อง host เลย

**สถานะ:** สคริปต์ทำแล้วและใช้งานได้จริง (`scripts/backup-daily.ps1` — ไม่ hardcode password
อ่านจาก `.secrets/moodle-db.env` ที่ runtime แทน) **แต่ตัว scheduler ที่จะรันมันทุกคืนไม่เคยถูกสร้างจริง**
— ตรวจพบวันที่ 2026-08-14: comment ใน `backup-daily.ps1` อ้างถึง `scripts/register-backup-task.ps1`
ว่าเป็นตัวลงทะเบียน Task Scheduler แต่ไฟล์นั้นไม่เคยมีอยู่จริง และไม่มี scheduled task ชื่อเกี่ยวกับ
backup/Netka/LMS อยู่ใน Task Scheduler ของเครื่องเลย (เช็คด้วย `Get-ScheduledTask`) ผลคือ backup
ที่เห็นใน log ก่อนหน้านี้ (2026-07-27, 2026-08-05) เป็นการรันมือ ไม่ใช่ auto — พอไม่มีใครรันมือต่อ
backup log ค้างไม่ขยับตั้งแต่ 2026-08-05 (9 วัน ณ วันที่ตรวจ) เขียน `scripts/register-backup-task.ps1`
แก้ไว้แล้ว (สร้าง Scheduled Task `NetkaAcademy-DailyBackup` รันทุกคืน 00:05 ด้วย LogonType S4U
ไม่ต้องเก็บ password) แต่ยังไม่ได้รันลงทะเบียนจริง — ต้องรอ confirm จากมนุษย์ก่อนสร้าง unattended
scheduled task ยาว (ดู TROUBLESHOOTING.md สำหรับรายละเอียด)

**ขั้นตอนแก้ (เดิม, เก็บไว้อ้างอิง):**
1. เขียนสคริปต์ dump ทั้ง 4 ฐานข้อมูล + MinIO buckets (ดูของจริงที่ `scripts/backup-daily.ps1`)
2. ตั้ง Windows Task Scheduler (หรือ cron ถ้าย้ายไป Linux host) ให้รันทุกคืน
3. **สำคัญที่สุด:** ให้ backup ไปอยู่ **นอกเครื่อง host เดิม** ด้วย (เช่น `Z:\Backup Staff` ที่มีอยู่แล้ว หรือ cloud storage)
   — backup ที่อยู่ดิสก์เดียวกับต้นฉบับไม่ใช่ backup ที่แท้จริง
4. ทดสอบ restore จริงอย่างน้อย 1 ครั้ง (backup ที่ไม่เคยทดสอบ restore = backup ที่ไม่รู้ว่าใช้ได้จริงหรือเปล่า)

**เกณฑ์ผ่าน:** มีไฟล์ backup ของเมื่อวานอยู่ในที่ปลอดภัยนอกเครื่อง host จริง + เคย restore ทดสอบสำเร็จ 1 รอบแล้ว

---

## ข้อ 3 — แก้ Moodle enrol ที่ fail แบบเงียบ (🔴 สูง)

**ปัญหา:** enrol เข้า Moodle โดยตรง fail แล้ว log warning เฉยๆ ไม่ block และไม่แจ้งใคร ผู้เรียนอาจคิดว่าลงทะเบียนสำเร็จ
ทั้งที่ Moodle ไม่มีข้อมูลจริง

**ขั้นตอนแก้ (เรียงตาม effort จากน้อยไปมาก):**
1. **ระยะสั้น:** เปลี่ยนจาก log warning เฉยๆ → ยิง notification เข้า `notifications` table ให้ admin เห็นทันทีที่ enrol
   Moodle fail (ตาราง notifications มีอยู่แล้ว ไม่ต้องสร้างใหม่)
2. **ระยะกลาง:** เพิ่ม retry queue (ใช้ Redis ที่มีอยู่แล้วในระบบ) แทนการ fail ทิ้งครั้งเดียว
3. **ระยะยาว (แก้ที่ราก):** สร้าง user-provisioning bridge จริงระหว่าง Keycloak UUID ↔ Moodle internal id
   (ตาราง `moodle_user_links` มีอยู่แล้วในสคีมา — ตรวจดูว่ามีข้อมูลจริงหรือว่างเปล่าเหมือนตารางอื่นๆ ที่เจอ)

**เกณฑ์ผ่าน:** สร้าง enrollment ที่จงใจให้ Moodle fail (เช่น ปิด Moodle ชั่วคราว) แล้วเห็น notification เตือน admin จริง
ไม่ใช่แค่ log เงียบๆ

---

## ข้อ 4 — เริ่มเขียน automated test จากจุดเสี่ยงสูงสุดก่อน (🔴 สูง แต่เป็นงานต่อเนื่องระยะยาว)

**สถานะ (2026-08-14):** เริ่มแล้วจริง — `backend/` มี Jest (`npm test` ผ่าน 33 tests / 9 suites) ครอบคลุม
`keycloak.guard.ts`, `roles.guard.ts`, `permission.guard.ts`, prerequisite gate ใน `enrollments.service.ts`
(`isPrerequisiteSatisfied`/`checkPrerequisite`), IDOR regression บน `profile.controller.ts#listFeedback` (ดู
NETKA_IMPROVEMENTS.md §6.1), และ `all-exceptions.filter.ts` ใหม่ (ข้อ 5 ด้านล่าง) — `frontend/` มี Vitest
(`npm test` ผ่าน 9 tests / 2 files) ครอบคลุม login/session flow และ `lib/api.ts`'s session-token attachment +
error parsing. ยังไม่ครบทุกจุดที่ระบุไว้ด้านล่าง (certificate issuance, mandatory-learning-rule enforcement,
`assertLearnerAccess`/`assertProgressReadAccess` ใน `content.controller.ts` ยังไม่มี test) — เพิ่มต่อได้ตาม
list เดิม. `.github/workflows/ci.yml` ที่จะรัน test ชุดนี้อัตโนมัติมีอยู่แล้ว แต่รันไม่ได้จริงเพราะโปรเจกต์นี้ยัง
ไม่มี git repo เลย (`git status` ที่ root ให้ "not a git repository") — ต้อง `git init` + push ไป remote (เช่น
GitHub) ก่อนถึงจะ trigger ได้จริง.

**ปัญหา:** 0 ไฟล์ test ในทั้งโปรเจกต์ — ไม่มี regression safety net เลย

**ขั้นตอนแก้ (อย่าพยายามทำ 100% coverage ทันที — เริ่มจากจุดที่พังแล้วเสียหายหนักสุดก่อน):**
1. `backend/src/auth/keycloak.guard.ts` + `roles.guard.ts` + `permission.guard.ts` — เขียน unit test ก่อนสุด
   เพราะพังแล้ว = รูรั่วความปลอดภัยทั้งระบบ
2. `assertLearnerAccess` / `assertProgressReadAccess` ใน `content.controller.ts` — ควบคุมว่าใครดู/แก้ progress ใครได้
3. Certificate issuance logic — พังแล้ว = ออกใบประกาศผิดคนหรือไม่ออกให้คนที่ควรได้
4. `mandatory-learning-rule` enforcement logic — เพิ่งจะเริ่มใช้งานจริงตาม `EMPLOYEE_DEVELOPMENT_ROADMAP.md` Phase 2
   ควรมี test คู่กับ feature ใหม่ที่กำลังจะ build เลย ไม่ต้องรอทำทีหลัง
5. ตั้ง CI (GitHub Actions หรือเทียบเท่า) ให้รัน test อัตโนมัติทุก PR หลังมี test ชุดแรกแล้ว

**เกณฑ์ผ่าน:** มี test suite อย่างน้อยครอบคลุม 4 จุดข้างต้น และรันผ่านใน CI ก่อน merge ทุกครั้ง

---

## ข้อ 5 — เพิ่ม error monitoring ส่วนกลาง (🟡 กลาง)

**สถานะ (2026-08-14):** ทำส่วนที่ทำได้โดยไม่ต้องมี external account แล้ว — `backend/src/common/logging/
request-id.middleware.ts` (ติด correlation id ทุก request, ตอบกลับเป็น header `X-Request-Id`) +
`backend/src/common/logging/all-exceptions.filter.ts` (global exception filter, log structured JSON
`{"level":"error",...}` ผ่าน stdout ปกติของ Nest ทุกครั้งที่มี exception ไม่ว่า 4xx/5xx, ใส่ `requestId`
กลับไปใน response body ด้วย) — เช็คจริงแล้วผ่าน `docker compose logs backend | grep '"level":"error"'`.
Sentry (หรือ SaaS เทียบเท่า) ที่ต้องมี DSN จริงจากบัญชีภายนอก **ยังไม่ได้ทำ** — ยังเป็นช่องว่างจริงตามที่ข้อนี้
ระบุไว้เดิม (ไม่มี alert เชิงรุกถ้าไม่มีใครไป grep log เอง), ต้องให้เจ้าของระบบสร้างบัญชี Sentry (free tier พอ)
แล้วส่ง DSN มาให้ต่อ `@sentry/node`/`@sentry/nextjs` เข้ากับจุดเดิมที่ทำไว้นี้.

**ปัญหา:** ไม่มี Sentry หรือบริการ log error ใดๆ เลย error ที่เกิดกับผู้ใช้จริงที่ไม่แจ้งเข้ามา ทีมจะไม่มีทางรู้

**ขั้นตอนแก้:**
1. เลือกบริการ (Sentry free tier พอเริ่มต้นได้) ต่อทั้ง `backend` (NestJS) และ `frontend` (Next.js)
2. เกาะไปกับ error state ที่มีอยู่แล้วทุกหน้า (ตาม `NETKA_IMPROVEMENTS.md` หมวด 3.2 — ทุกหน้ามี `loadError` อยู่แล้ว
   แค่เพิ่มการยิง error เข้า Sentry ตรงจุดเดิมที่ catch ไว้แล้ว ไม่ต้องเขียนใหม่)
3. ตั้ง alert แจ้งทีมทันทีเมื่อ error rate ผิดปกติ

**เกณฑ์ผ่าน:** จงใจทำให้เกิด error 1 จุด แล้วเห็น alert เข้ามาโดยไม่ต้องมีใครแจ้ง

---

## ข้อ 6 — รวม Department type ให้เหลือ single source of truth จริง (🟡 กลาง)

**ปัญหา:** Backend รวมไว้ที่ `backend/src/department/departments.ts` แล้ว แต่ `frontend/lib/api.ts` ยัง mirror ค่าด้วยมือ

**ขั้นตอนแก้:**
1. Generate type ฝั่ง frontend จาก backend อัตโนมัติตอน build (เช่น export เป็น OpenAPI schema แล้ว generate type,
   หรือย้าย `departments.ts` เป็น shared package ที่ทั้ง backend/frontend import ร่วมกันถ้าโครงสร้าง monorepo เอื้อ)
2. ลบคอมเมนต์ "จำ sync มือ" ออก แทนที่ด้วย build step ที่ fail ถ้าค่าไม่ตรงกัน

**เกณฑ์ผ่าน:** แก้ค่าใน `departments.ts` ฝั่งเดียว แล้ว frontend ได้ค่าใหม่โดยไม่ต้องแก้ไฟล์ที่สอง

---

## ข้อ 7 — เปิด ETL/reconciliation จริงระหว่าง Moodle DB ↔ Reporting DB (🟡 กลาง — ตรงกับ Phase 3 ของ EMPLOYEE_DEVELOPMENT_ROADMAP.md)

ทำพร้อมกับ Phase 3 ของแผนพัฒนาพนักงานได้เลย ไม่ต้องแยกทำสองรอบ — ดูรายละเอียดในเอกสารนั้น (`dashboard.module.ts`,
`ai-assistant.service.ts`)

---

## ข้อ 8 — วางกระบวนการดูแล Moodle image ที่ build เอง (🟡 กลาง)

**ปัญหา:** ตั้งแต่ Bitnami เลิกให้ image ฟรี (ส.ค. 2025) ทีม build เองใน `moodle-plugin/` — ไม่มีใครรับผิดชอบ patch
security update ต่อจากนี้

**ขั้นตอนแก้:**
1. กำหนดคนรับผิดชอบตรวจ Moodle security release ทุกเดือน (Moodle ประกาศ security advisory เป็นระยะ)
2. ตั้งกำหนดการ rebuild image + ทดสอบ regression พื้นฐาน (ต้องมี test จากข้อ 4 ก่อนถึงจะมั่นใจได้ว่า rebuild แล้วไม่พัง)

---

## ข้อ 9 — ตั้ง routine อัปเดตเอกสารให้ตรงกับสถานะจริง (🟢 ต่ำ แต่ทำง่าย ควรทำ)

**ปัญหา:** เอกสารวิเคราะห์ที่มีอยู่ (SYSTEM_STATUS_REPORT, GAP_ANALYSIS) ล้าสมัยเร็วกว่าที่คิด — ตัวเลขจริงใน DB ต่างจาก
เอกสารอย่างมีนัยสำคัญภายในไม่กี่สัปดาห์

**ขั้นตอนแก้:**
1. เติม "วันหมดอายุ/ควรตรวจซ้ำ" กำกับไว้บนสุดของเอกสารประเภทนี้ทุกฉบับ (เช่น "ตัวเลขนี้อาจไม่ตรงแล้วถ้าอ่านหลัง +30 วัน
   ให้ query DB ซ้ำก่อนอ้างอิง")
2. ทำ query สรุปสถานะ (จำนวนคอร์ส/enrollment/certificate/department) เป็น 1 คำสั่งสั้นๆ ที่ใครก็รันเช็คเองได้ทันที
   แทนต้องอ่านเอกสารเก่าเชื่อเลย

---

## สรุปตารางลำดับความสำคัญ

| ลำดับ | ข้อ | ความรุนแรง | Effort | ทำก่อน/หลังอะไร |
|---|---|---|---|---|
| 1 | Keycloak IaC | 🔴 | กลาง | ทำได้ทันที ไม่ต้องรออะไร |
| 2 | Backup อัตโนมัติ | 🔴 | กลาง | ทำได้ทันที ไม่ต้องรออะไร |
| 3 | Moodle enrol silent fail | 🔴 | ต่ำ-กลาง | ทำได้ทันที |
| 4 | Automated test (จุดเสี่ยงสูงก่อน) | 🔴 | สูง (ต่อเนื่อง) | **เริ่มแล้ว 2026-08-14** — ดูสถานะในข้อ 4 (backend 33 tests, frontend 9 tests) — งาน CI ยังรอ git repo |
| 5 | Error monitoring | 🟡 | ต่ำ | **ทำครึ่งหนึ่งแล้ว 2026-08-14** — structured log + correlation id เสร็จ, Sentry จริงยังรอ DSN จากเจ้าของระบบ |
| 6 | Department type รวมศูนย์ | 🟡 | ต่ำ-กลาง | ทำก่อน Phase 0 ของ EMPLOYEE_DEVELOPMENT_ROADMAP.md เพื่อไม่ให้พลาดจุดเดิมซ้ำ |
| 7 | ETL/reconciliation จริง | 🟡 | สูง | รวมกับ Phase 3 ของ EMPLOYEE_DEVELOPMENT_ROADMAP.md |
| 8 | Moodle image maintenance process | 🟡 | ต่ำ (process) | ทำได้ทันที |
| 9 | Routine อัปเดตเอกสาร | 🟢 | ต่ำ | ทำได้ทันที |

**ก้าวแรกที่ควรทำวันนี้:** ข้อ 1 (Keycloak export realm) — ใช้เวลาไม่ถึงชั่วโมง แต่ปิดความเสี่ยง "ระบบไม่ปลอดภัยแบบไม่มี
ใครรู้ตัว" ได้ทันที เป็นความเสี่ยงร้ายแรงที่สุดในรายการนี้
