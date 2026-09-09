# LMS Project — Starter Codebase

โค้ดเริ่มต้นสำหรับ Phase 1 ตาม LMS_Implementation_Roadmap.docx
อ้างอิง CLAUDE.md สำหรับบริบทเต็มของโปรเจกต์

## โครงสร้างโฟลเดอร์

```
lms-project/
├── frontend/          Next.js — หน้าเว็บที่ผู้เรียน/หัวหน้างาน/ผู้บริหารใช้
├── backend/           NestJS — Custom Service Layer (Skill Matrix, AI Assistant, Dashboard API)
├── moodle-plugin/     moodle-docker — build context ของ Moodle เอง
│                      (enrol_deptassign ปลั๊กอินเดิมถูกลบแล้ว — เป็น dead code ที่ไม่มี
│                      services.php ให้เรียกใช้ และฟีเจอร์เดียวกันถูกสร้างจริงใน backend
│                      ผ่าน Postgres แทนแล้ว ดู department/ + enrollments/ + notifications/)
└── docker-compose.yml รวม core services: Moodle, MariaDB, PostgreSQL, Backend, Frontend, Keycloak, MinIO
                         และ optional profiles: vector index, QA expiry, PDPA retention
```

## วิธีรันครั้งแรก (Local Development)

### 1. เตรียม Environment
ไฟล์ใช้งานจริงอยู่ใต้ `.secrets/` และถูกตัดออกจาก Git ทั้งหมด ให้สร้างจากตัวอย่างใน `config/secrets/` แล้วกรอกค่าจริงเฉพาะในเครื่อง:
- `.secrets/backend.env` → ค่าเชื่อมต่อ Backend และ service credentials
- `.secrets/frontend.env` → NextAuth และ Keycloak client credentials
- `.secrets/*.env` ที่เหลือ → credentials ของฐานข้อมูล, MinIO และ Keycloak

### 2. รันทั้งระบบด้วย Docker Compose
```bash
docker compose up -d
```
ครั้งแรกจะ **build** image ของ Moodle เอง (ไม่ได้ pull สำเร็จรูปแบบเดิมอีกต่อไป เพราะ Bitnami เลิกให้ใช้ image ฟรีตั้งแต่ส.ค. 2025) จึงอาจใช้เวลานานกว่าปกติในการ build ครั้งแรก รอสักครู่ให้ทุก container พร้อม แล้วเปิด:
- Moodle: http://localhost:8080 (ทำ install wizard ครั้งแรก — **ตอนนี้ต้องตั้ง Username/Password ของ Admin เองผ่านหน้าจอ ไม่มีการสร้างให้อัตโนมัติแบบ Bitnami เดิม**)
- Frontend: http://localhost:3000
- Backend API: http://localhost:4000
- Keycloak Admin: http://localhost:8081
- MinIO Console: http://localhost:9001
- Agent Universe (ระบบหลักแบบ standalone): http://localhost:3100/agent-universe

Agent Universe ไม่ได้ฝังอยู่ใน LMS พอร์ต 3000 และไม่มี route /agent-universe ใน frontend ของ LMS

ตอน Install Wizard ถามข้อมูลฐานข้อมูล ให้กรอกตามนี้ (ตรงกับ `moodle-db` ใน docker-compose.yml):
- Database host: `moodle-db`
- Database name: `moodle`
- Database user: `moodle`
- Database password: ดูค่าปัจจุบันที่ `.secrets/moodle-db.env` (`MARIADB_PASSWORD`) — อย่า hardcode
  ในเอกสารนี้ เพราะ password ถูกหมุนเวียน (rotate) เป็นระยะ ล่าสุด rotate 2026-08-11
  หลัง credential เดิมหลุดไปใน agent transcript

### 3. ติดตั้ง Moodle Plugin
Plugin ถูก mount เข้า container Moodle อัตโนมัติผ่าน docker-compose.yml แล้ว
เข้า Moodle Admin > Site administration > Notifications เพื่อให้ Moodle ติดตั้ง plugin ให้เสร็จ

### 4. สร้าง Moodle Web Service Token
Site administration > Server > Web services > Manage tokens
สร้าง token แล้วนำไปใส่ใน `.secrets/backend.env` -> `MOODLE_WS_TOKEN`

### 5. Restart backend ให้อ่านค่า .env ใหม่
`docker compose restart` ใช้ env snapshot เดิม ไม่อ่านไฟล์ .env ที่เพิ่งแก้ — ต้อง recreate container ด้วย `up -d` แทน:
```bash
docker compose up -d backend
```

## รันแบบไม่ใช้ Docker (แยกทีละส่วน สำหรับ dev เร็วๆ)

```bash
# Backend
cd backend
npm install
npm run start:dev

# Frontend (อีก terminal)
cd frontend
npm install
npm run dev
```
(กรณีนี้ต้องมี Moodle + PostgreSQL รันอยู่แล้วที่อื่น เช่นผ่าน `docker compose up moodle moodle-db reporting-db`)

## สถานะโค้ดตอนนี้ — สิ่งที่ยังเป็น Stub / ต้องทำต่อ

- `ai-assistant.service.ts` → `searchCourseContent()` ยังไม่ต่อ pgvector จริง (ตอนนี้ return ข้อความ mock)
- `dashboard.module.ts` → `getExecutiveSummary()` ยังไม่ query PostgreSQL จริง (ต้องรอ ETL job)
- `courses.module.ts` → `assignToDepartment()` ยังไม่ join กับ HRIS sync table จริง
- Moodle plugin ยังไม่มีหน้า UI ฟอร์ม (edit_form.php) สำหรับให้หัวหน้างานกดมอบหมายผ่านหน้า Moodle เอง — ตอนนี้ออกแบบไว้ให้เรียกผ่าน `assign_to_department()` โดยตรงจาก Custom API

ดู `LMS_Implementation_Roadmap.docx` Phase 1 สำหรับ Definition of Done แบบเต็ม ก่อนถือว่า Phase 1 เสร็จ
