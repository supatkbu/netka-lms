# Netka Academy — รายงานสถานะระบบ

**วันที่ตรวจสอบ:** 2026-07-08
**ผู้ตรวจสอบ:** Claude Code

---

## 1. สรุปผลการตรวจสอบ

ระบบทั้งหมด **รีสตาร์ทใหม่ทั้งชุดเรียบร้อยแล้ว** และผ่านการตรวจสอบแบบ end-to-end จริง (ไม่ใช่แค่เช็ค `docker compose ps`) — ทดสอบ login ผ่าน Keycloak SSO จริง, ได้ session จริง, และเรียก API ผ่าน token จริงสำเร็จ

| Container | สถานะ |
|---|---|
| netka-backend | Up (healthy) ✅ |
| netka-frontend | Up ✅ |
| netka-moodle | Up ✅ |
| netka-moodle-db | Up (healthy) ✅ |
| netka-keycloak | Up ✅ |
| netka-reporting-db | Up (healthy) ✅ |
| netka-vector-db | Up (healthy) ✅ |
| netka-redis | Up (healthy) ✅ |
| netka-minio | Up ✅ |

---

## 2. ปัญหาที่พบและแก้ไข: "API Error: Unable to connect to API (ConnectionRefused)"

### สาเหตุที่แท้จริง

ใน `docker-compose.yml` เดิม service `backend` **ไม่มี healthcheck** และ `frontend` รอแค่ `condition: service_started` (แปลว่า "โปรเซสเริ่มทำงานแล้ว") ไม่ใช่ `service_healthy` ("พร้อมรับ request จริง")

ปัญหาคือ NestJS backend ใช้เวลาไม่กี่วินาที (ต่อฐานข้อมูล + TypeORM sync + โหลด module ทั้งหมด) กว่าจะเปิดพอร์ต 4000 จริง — ถ้า frontend container เริ่มทำงานเร็วกว่า และมีคนเปิดเว็บทันทีหลัง `docker compose up`/restart ก็จะเจอ `ConnectionRefused` เพราะ backend ยังไม่ listen พอร์ต

### การแก้ไข

แก้ `docker-compose.yml`:
1. เพิ่ม healthcheck จริงให้ `backend` (เช็ค `wget http://localhost:4000/` ซึ่งเป็น endpoint สุขภาพที่มีอยู่แล้ว)
2. เปลี่ยน `frontend` ให้ `depends_on: backend: condition: service_healthy` แทน `service_started`

ผลคือตอนนี้ frontend container จะไม่เริ่มทำงานจนกว่า backend จะพร้อมรับ request จริง — ยืนยันแล้วจาก log การ restart ล่าสุด: `Container netka-backend Healthy` ขึ้นก่อน `Container netka-frontend Starting` เสมอ

---

## 3. การเปลี่ยนแปลงใน docker-compose.yml (รอบนี้)

```yaml
backend:
  healthcheck:
    test: ["CMD", "wget", "-qO-", "http://localhost:4000/"]
    interval: 5s
    timeout: 5s
    retries: 10
    start_period: 15s

frontend:
  depends_on:
    backend:
      condition: service_healthy   # เดิมเป็น service_started
```

พร้อมคอมเมนต์อธิบายสาเหตุ (ข้อ 11) ต่อจากรายการ fix เดิม 10 ข้อในหัวไฟล์ — เพื่อไม่ให้ปัญหานี้ถูกแก้ผิดทางซ้ำในอนาคต

---

## 4. ผลการทดสอบ end-to-end หลัง restart

1. **Backend health**: `GET http://localhost:4000/` → `{"status":"ok","service":"netka-academy-backend"}`
2. **Frontend**: `http://localhost:3000/` → 307 (redirect ไป login ตามปกติสำหรับ route ที่ต้อง auth)
3. **Moodle**: `http://localhost:8080/` → 200
4. **Keycloak realm**: `http://localhost:8081/realms/netka-academy` → 200
5. **SSO Login เต็มรูปแบบ** (จำลอง browser จริงด้วย cookie jar ผ่าน NextAuth → Keycloak → callback):
   - Login ด้วย `employee` / `Netka#2026` สำเร็จ
   - ได้ NextAuth session จริง พร้อม role `employee` และ Keycloak access token จริง
   - เข้าหน้า `/dashboard` ได้ 200 (ไม่ใช่ redirect กลับไป login)

**สรุป: ระบบ SSO และการเชื่อมต่อ Frontend ↔ Backend ↔ Keycloak ↔ Moodle ทำงานถูกต้องสมบูรณ์หลัง restart**

---

## 5. ข้อมูลปัจจุบันในระบบ (ไม่กระทบจากการ restart — อยู่ใน volume ถาวร)

| รายการ | จำนวน |
|---|---|
| รายวิชา (course_meta) | 19 (รวม NDPP/NLG/NSDX 12 วิชา + วิชาเดิม 7 วิชา) |
| กฎบังคับเรียนตามแผนก (mandatory_course_rule) | 36 |
| การกำหนดแผนกพนักงาน (user_department) | 7 |
| การลงทะเบียนเรียน (enrollments) | 12 |
| ใบประกาศนียบัตรที่ออกแล้ว (certificates) | 2 |

---

## 6. Known issues อื่นที่ยังไม่แก้ (นอกขอบเขตงานนี้ — บันทึกไว้เพื่อความโปร่งใส)

- ~~Moodle ไม่มี healthcheck~~ **แก้แล้ว** — เพิ่ม healthcheck จริง (`wget` ต่อ `http://localhost/`, `start_period: 90s` เพราะ Moodle บูตช้ากว่าบริการอื่น) และเปลี่ยน backend's `depends_on: moodle` เป็น `service_healthy` แทน `service_started`
- ไม่มี user-provisioning bridge ระหว่าง Keycloak (UUID) กับ Moodle (internal integer id) — enrol เข้า Moodle โดยตรงจะ fail แบบ silent (log warning แต่ไม่ block การใช้งาน) ตามที่ตัดสินใจไว้ในรอบพัฒนา department enforcement ก่อนหน้านี้
- Executive Dashboard, Skill Gap, Badge/แต้มสะสม ยังเป็น mock/placeholder ตามที่ระบุใน `HOW_TO_USE.md` ส่วนที่ 5
- ~~`BulkImportService.import()` (CSV นำเข้าพนักงานเป็นชุด, `backend/src/org-structure/bulk-import.module.ts`) ยังคงไม่เขียนแถว `user_department` ให้~~ **[17 ส.ค. 2569] แก้แล้ว** — เพิ่มคอลัมน์ `department` เข้า template CSV (`username,first_name,last_name,email,org_unit_slug,position,role_level,department`), validate ต่อแถวด้วย `DEPARTMENTS.includes()` (แถวไหน department ไม่ถูกต้อง/ว่าง → fail เฉพาะแถวนั้น ไม่ล้มทั้งไฟล์ เหมือน validate role_level/org_unit_slug เดิม) แล้วเรียก `this.departments.setUserDepartment(userId, row.department, row.position, importedBy)` ตามลำดับเดียวกับ `createEmployee()` (single-user path) — ไม่ได้ auto-guess department จาก org_unit_slug ผ่าน `department_enum_org_unit_map` ตามที่บันทึกไว้ก่อนหน้านี้ว่าเสี่ยงเดาผิด แต่ให้ผู้ import กรอกเองต่อแถวแทน ตรงตามแนวทางที่ระบุไว้ในบันทึกนี้ก่อนหน้า อัปเดต hint text/หน้า `/admin/users/bulk-import` ให้ตรงคอลัมน์ใหม่ด้วยแล้ว. **ผู้ใช้ที่ import ผ่าน CSV ก่อนวันที่แก้นี้ยังไม่มี `user_department` row (ไม่ได้ backfill อัตโนมัติ)** — ต้องให้แอดมินไล่ตั้ง department ทีละคนผ่านหน้า "แก้ไขแผนก" (หรือ query `user_org_units` เทียบ `user_department` หาผู้ใช้ที่ขาด แล้วเติมด้วยมือ/สคริปต์แยกต่างหาก)
- **[17 ส.ค. 2569] แก้แล้ว — ไม่มี HTTP security header เลยทั้งระบบ.** เพิ่ม `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy` ใน `frontend/next.config.js` (`headers()`, ครอบคลุมทุก route รวมถึง `/login`/`/verify`/`api/auth` ที่ `middleware.ts` matcher ไม่ครอบคลุม) และเพิ่ม `helmet` เข้า `backend/src/main.ts` (ลบ `X-Powered-By: Express` ไปด้วย) ไม่ใส่ `Strict-Transport-Security` เพราะทั้งระบบยังรันบน plain HTTP/localhost ล้วน (ไม่มี TLS termination ที่ไหนเลย) — ใส่ไปตอนนี้จะไม่มีผลอะไร ควรใส่ตอนมี reverse proxy จริงที่ทำ TLS ให้ **ค้างไว้เป็นงานต่อยอด (ไม่เร่งด่วน):** CSP ปัจจุบันใช้ `'unsafe-inline'` ทั้ง `script-src`/`style-src` เพราะ Next.js App Router มี inline hydration `<script>` ทุกหน้า และโค้ดมี `style={{...}}` แบบ inline อยู่ 59+ ไฟล์ — ถ้าจะรัดกุมกว่านี้ต้องทำ nonce-based CSP ผ่าน `middleware.ts` ซึ่งต้องแก้ matcher ที่ตอนนี้ exclude `/login`/`/verify` อยู่ด้วย (มีความเสี่ยงต่อ auth flow ถ้าทำไม่รอบคอบ จึงยังไม่ทำในรอบนี้) — **[18 ส.ค. 2569] แก้เพิ่ม:** CSP วันที่เพิ่มนี้ตั้ง `media-src 'self' blob:` ไว้ ซึ่งไม่ครอบคลุม origin ของ MinIO (`http://localhost:9000`) — ตอนนั้นยังไม่เป็นปัญหาเพราะวิดีโอยังโหลดผ่าน blob fetch (same-origin) แต่หลัง Architecture fix ใน `learning/[id]/page.tsx` เปลี่ยนไปใช้ presigned MinIO URL ตรงๆ เป็น `<video src>` (คนละ origin) ทำให้วิดีโอทุกคลิปเล่นไม่ได้จริงแบบเงียบๆ (CSP block, ไม่มี error โผล่ที่ UI) — พบและแก้ผ่าน browser reproduction จริงแล้ว รายละเอียดเต็มดู `NETKA_IMPROVEMENTS.md` หมวด 8.4

---

## 7. คำสั่งที่ใช้ได้ทันทีถ้าต้องการเช็คสถานะเองในอนาคต

```powershell
# เช็คสถานะทุก container
docker compose ps

# ดู log เฉพาะตัวที่สงสัย
docker compose logs backend --tail 50
docker compose logs frontend --tail 50

# รีสตาร์ททั้งระบบแบบสะอาด (ใช้ได้เสมอ ไม่เสียข้อมูลเพราะทุกอย่างอยู่ใน named volume)
docker compose down
docker compose up -d --build
```

ดู `HOW_TO_USE.md` สำหรับคู่มือการใช้งานเต็มรูปแบบ และ `TROUBLESHOOTING.md` สำหรับปัญหา container crash loop แบบอื่น
