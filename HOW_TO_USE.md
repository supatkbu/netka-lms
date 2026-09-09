# คู่มือการเข้าใช้งานระบบ Netka Academy

> ระบบนี้รันผ่าน Docker Compose ทั้งหมด (Moodle, Keycloak, Backend, Frontend, ฐานข้อมูลต่างๆ) —
> ดู `docker-compose.yml` สำหรับรายละเอียดทางเทคนิค และ `CLAUDE.md` สำหรับบริบทโปรเจกต์เต็ม

## 1. เริ่มระบบ

```powershell
docker compose up -d
```

รอจนทุก container พร้อม (เช็คด้วย `docker compose ps` — ตัวที่มี healthcheck ต้องขึ้น `healthy`):
`moodle-db`, `reporting-db`, `moodle`, `keycloak` และ `minio` ต้องพร้อมก่อน frontend/backend ใช้งานได้

เปิด service เสริมเฉพาะเมื่อจำเป็น: docker compose --profile optional up -d (vector), --profile qa (บัญชีทดสอบ) หรือ --profile compliance (PDPA retention).

## 2. เข้าใช้งานหน้าเว็บหลัก (Netka Academy)

เปิด **http://localhost:3000** (⚠ อัปเดต 2026-08-21: เอกสารก่อนหน้านี้ระบุ IP ผ่าน ZeroTier
`172.24.109.228:3000` แต่ค่านั้นถูก revert กลับมาเป็น localhost-only ตั้งแต่ 2026-08-14 แล้ว —
`docker-compose.yml` ปัจจุบัน bind ทั้ง frontend/keycloak เข้ากับ `127.0.0.1` เท่านั้น ไม่เปิดผ่าน IP นั้นอีกต่อไป
ดู comment ใน `docker-compose.yml` และ `docker-compose.yml.bak-20260814-before-zerotier-revert` ถ้าต้องเปิด LAN อีกครั้งในอนาคต)

1. กดปุ่ม **"เข้าสู่ระบบผ่าน SSO องค์กร"**
2. ระบบจะพาไปหน้า Login ของ Keycloak (`localhost:8081`)
3. สำหรับ smoke test ให้ใช้บัญชีด้านล่าง โดยอ่านรหัสผ่านจากไฟล์ local-only ที่กำหนดไว้
4. หลังล็อกอินสำเร็จ จะถูกพากลับมาที่ระบบ พร้อมเมนูซ้ายมือที่ตรงกับบทบาทของบัญชีนั้น

### บัญชีทดสอบ (Realm: `netka-academy`)

> **อัปเดต 2026-08-21:** ตรวจสอบ live users จริงผ่าน Keycloak admin API แล้ว — realm ปัจจุบันมีผู้ใช้ทั้งหมดเพียง
> 5 บัญชี: `admin`, `supat`, `test.admin`, `test.manager`, `test.executive`. บัญชี `sso-smoke-test`
> ที่เอกสารเดิมอ้างถึง **ไม่มีอยู่จริงในระบบแล้ว** (มีแต่ตัวแปร `.secrets/sso-smoke.env` และสคริปต์ที่ยังอ้างถึงมันอยู่ —
> ต้องสร้างบัญชีใหม่ใน Keycloak หรือแก้สคริปต์ให้ใช้บัญชีที่มีอยู่จริงก่อนจะรัน `test-sso-smoke.ps1` ได้สำเร็จ)

| Username | บทบาท | หมายเหตุ | แหล่งรหัสผ่าน |
|---|---|---|---|
| `test.executive` | ผู้บริหาร (`executive`) | ใช้ทดสอบ Executive Dashboard | `.secrets/test-executive.env` (local-only, ห้าม commit) |
| `test.manager` | หัวหน้างาน (`manager`) | ใช้ทดสอบ Team Dashboard | `.secrets/test-manager.env` (local-only, ห้าม commit) |
| `test.admin` | ผู้ดูแลระบบ (`admin`) | อัปเดต 2026-09-09: บัญชีนี้ใช้ไม่ได้จริงมาตลอด (requiredActions: CONFIGURE_TOTP, UPDATE_PASSWORD ค้างอยู่ ไม่มีใครตั้งให้) — รีเซ็ต password ผ่าน Keycloak Admin API แล้วและเคลียร์ requiredActions ทิ้งบน **local Docker Desktop** เท่านั้น (ยังไม่ได้ทำบน production Swarm) ตอนนี้ login ด้วย username/password ตรงๆ ได้แล้ว | `.secrets/test-admin.env` (local-only, ห้าม commit) |
| `supat` | พนักงาน (`employee`) | บัญชีพนักงานจริง | Secret ภายในเครื่อง |

บัญชี `sso-smoke-test` (ถ้าถูกสร้างขึ้นใหม่ในอนาคต) มีไว้ใช้ทดสอบ authorization-code flow, NextAuth session, Dashboard และ protected Backend API แบบ end-to-end โดยไม่บันทึกรหัสผ่านลงในเอกสาร รันซ้ำได้ด้วย:

```powershell
powershell -ExecutionPolicy Bypass -File ".\scripts\test-sso-smoke.ps1"
```

สคริปต์จะอ่าน `LMS_SSO_BASE_URL`, `SSO_SMOKE_USERNAME` และ `SSO_SMOKE_PASSWORD` จาก Environment ก่อน และใช้ไฟล์ local-only เป็น fallback สำหรับการทดสอบในเครื่อง โดยจะไม่แสดงรหัสผ่านในผลลัพธ์

CI มี job `sso-smoke` สำหรับรันตามเวลาและสั่งรันด้วยตนเอง เมื่อกำหนด Repository Variable `LMS_SSO_BASE_URL` และ GitHub Secrets `SSO_SMOKE_USERNAME`/`SSO_SMOKE_PASSWORD` แล้ว หากยังไม่กำหนดค่า job นี้จะถูกข้ามโดยไม่กระทบ push/pull-request checks

บทบาทถูกกำหนดจาก Keycloak realm role จริง ไม่ใช่ปุ่มสลับมุมมองแบบ mockup

## 3. ระบบอื่นๆ ที่เข้าถึงได้โดยตรง

| ระบบ | URL | Username | แหล่งข้อมูลรับรอง |
|---|---|---|---|
| Moodle (Core LMS) | http://localhost:8080 | `admin` | Secret/configuration ภายในเครื่อง (ห้ามบันทึกในเอกสารหรือ commit) |
| Keycloak Admin Console | http://localhost:8081 | `admin` | Secret/configuration ภายในเครื่อง (ห้ามบันทึกในเอกสารหรือ commit) |
| MinIO Console | http://localhost:9001 | lmsadmin | Secret/configuration ภายในเครื่อง (ห้ามบันทึกในเอกสารหรือ commit) |
| Agent Universe (ระบบหลักแบบ standalone) | http://localhost:3100/agent-universe | ไม่ใช้บัญชี LMS | อ่านข้อมูล Agent จริงจาก D:\LMS\.claude และแยกจาก LMS พอร์ต 3000 |

**ข้อควรระวัง**: บัญชี Keycloak Admin Console เป็นบัญชีผู้ดูแลระบบ identity และไม่ใช่บัญชี `sso-smoke-test` ของหน้า LMS

## 4. สิ่งที่ทดสอบได้จริงตอนนี้ (ต่อกับข้อมูลจริง ไม่ใช่ mock)

- ล็อกอินผ่าน Keycloak SSO ด้วย `sso-smoke-test` พร้อม role `employee`, NextAuth session, Dashboard และ protected API จริง
- **เลือกรายวิชา**: ดึงรายวิชาจริงจาก Moodle ผ่าน Web Service API (มีวิชาตัวอย่าง `NDPP01` ให้แล้ว)
- **ลงทะเบียนเรียน**: สร้าง enrollment จริงใน PostgreSQL + enrol user จริงใน Moodle
- **จัดการรายวิชา (Admin)**: ขั้นตอน "เผยแพร่วิชา" สร้างวิชาจริงใน Moodle ผ่าน `core_course_create_courses`
- **Team Dashboard (Manager)**: roster คำนวณจาก enrollment ที่ manager คนนั้นมอบหมายจริง (ไม่ใช่ mock)
- **AI Assistant** ในหน้าเรียน: เรียก Claude API จริง
- **Retry Loop**: ปุ่ม "จำลอง: สอบผ่าน/ไม่ผ่าน" ในหน้าเรียน บันทึกผลจริงลง enrollment

## 5. สิ่งที่ยังเป็น mock/placeholder (ตามที่ CLAUDE.md ระบุไว้ตั้งแต่ต้น)

- **Executive Dashboard**: ส่วน `skillGapAvg`/`trainingRoi` ยังเป็น placeholder (ค่าคงที่ 0 — ไม่มีแหล่งข้อมูลจริงในระบบ) แต่ตารางหลัก (ภาพรวมแผนก/ทีม, Completion Rate, Group Score) คำนวณจริงจาก PostgreSQL reporting ทุกครั้งที่โหลดหน้า ไม่ใช่ mock แล้ว (ดู `TEAM_GROUP_SCORING_DESIGN.md` สำหรับฟีเจอร์ Group Score ล่าสุด)
- **Skill Gap / Auto-Recommend**: ต้องมี Competency Framework จาก HR ก่อนถึงจะเป็นของจริงได้ (Phase 3 ตาม roadmap — ห้ามเร่งทำก่อน)
- **Manager "รออนุมัติ"**: ยังเป็น UI ตัวอย่าง เพราะ self-enroll แบบมี approval gate ยังไม่มีในระบบ (ต้องเพิ่ม state ใหม่ใน Enrollment)
- **Badge/คะแนนสะสม** ในหน้าหลัก: ยังเป็นข้อมูลตัวอย่าง ไม่มีระบบสะสมแต้มจริง

## 6. ข้อควรระวังเวลาแก้ไข config

ถ้าแก้ไฟล์ภายใต้ `.secrets/` ให้ใช้:
```powershell
docker compose up -d backend    # หรือ frontend
```
**ห้ามใช้ `docker compose restart`** — คำสั่ง restart จะรันคอนเทนเนอร์เดิมด้วยค่า environment เดิมที่ตั้งไว้ตอนสร้างคอนเทนเนอร์ครั้งแรก ไม่อ่านไฟล์ `.env` ใหม่ ต้อง `up -d` เพื่อสร้างคอนเทนเนอร์ใหม่เท่านั้นถึงจะเห็นค่าที่แก้

ถ้าแก้โค้ด (`.ts`/`.tsx`) ต้อง rebuild ด้วย:
```powershell
docker compose up -d --build backend    # หรือ frontend
```

## 7. ถ้าระบบมีปัญหา

- เช็คสถานะ: `docker compose ps`
- ดู log ของ service ที่มีปัญหา: `docker compose logs -f backend` (หรือ frontend/moodle/keycloak)
- รีสตาร์ททั้งระบบแบบไม่เสียข้อมูล (ทุกอย่างอยู่ใน named volumes รวมถึง Keycloak realm แล้ว):
  ```powershell
  docker compose down
  docker compose up -d
  ```
- ดูรายละเอียดปัญหาที่เจอมาก่อนหน้านี้และวิธีแก้ที่ `TROUBLESHOOTING.md`
