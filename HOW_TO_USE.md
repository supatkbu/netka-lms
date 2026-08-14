# คู่มือการเข้าใช้งานระบบ Netka Academy

> ระบบนี้รันผ่าน Docker Compose ทั้งหมด (Moodle, Keycloak, Backend, Frontend, ฐานข้อมูลต่างๆ) —
> ดู `docker-compose.yml` สำหรับรายละเอียดทางเทคนิค และ `CLAUDE.md` สำหรับบริบทโปรเจกต์เต็ม

## 1. เริ่มระบบ

```powershell
docker compose up -d
```

รอจนทุก container พร้อม (เช็คด้วย `docker compose ps` — ตัวที่มี healthcheck ต้องขึ้น `healthy`):
`moodle-db`, `reporting-db`, `redis` ต้อง healthy ก่อน `moodle`/`backend`/`frontend` จะเริ่มได้

## 2. เข้าใช้งานหน้าเว็บหลัก (Netka Academy)

เปิด **http://172.24.109.228:3000**  (⚠ ไม่ใช่ `localhost:3000` — NEXTAUTH_URL/KEYCLOAK_ISSUER ผูกไว้กับ IP นี้ตายตัว
เปิดผ่าน localhost แล้ว sign-in จะพากลับมาที่ 172.24.109.228:3000 เสมอ ทำให้ session cookie ไม่ตรงกับ origin ที่เปิดค้างไว้
— ยืนยันซ้ำอีกครั้งในรอบตรวจ 2026-08-11 ว่ายังเป็นแบบนี้)

1. กดปุ่ม **"เข้าสู่ระบบผ่าน SSO องค์กร"**
2. ระบบจะพาไปหน้า Login ของ Keycloak (`172.24.109.228:8081`, ไม่ใช่ `localhost:8081`)
3. สำหรับ smoke test ให้ใช้บัญชีด้านล่าง โดยอ่านรหัสผ่านจากไฟล์ local-only ที่กำหนดไว้
4. หลังล็อกอินสำเร็จ จะถูกพากลับมาที่ระบบ พร้อมเมนูซ้ายมือที่ตรงกับบทบาทของบัญชีนั้น

### บัญชีทดสอบ (Realm: `netka-academy`)

| Username | บทบาท | มองเห็นเมนู | แหล่งรหัสผ่าน |
|---|---|---|---|
| `sso-smoke-test` | พนักงาน (`employee`) | หน้าหลัก, เลือกรายวิชา, เส้นทางการเรียนรู้ | `.secrets/sso-smoke.env` (local-only, ห้าม commit) |

บัญชีนี้ใช้ทดสอบ authorization-code flow, NextAuth session, Dashboard และ protected Backend API แบบ end-to-end โดยไม่บันทึกรหัสผ่านลงในเอกสาร รันซ้ำได้ด้วย:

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
