# แผนพัฒนาระบบ Netka Academy — เพื่อให้ "พัฒนาพนักงานได้จริง"

**วันที่จัดทำ:** 2026-08-04
**ผู้จัดทำ:** Claude Code
**สืบเนื่องจาก:** การวิเคราะห์สถานะระบบจริง (query DB สด ณ วันที่จัดทำ) เทียบกับ `SYSTEM_STATUS_REPORT.md`,
`DEPARTMENT_COURSE_GAP_ANALYSIS.md`, `DEPARTMENT_COURSE_STRUCTURE.md`, `NETKA_IMPROVEMENTS.md` ที่มีอยู่แล้ว
**บทสรุปการวิเคราะห์ที่มาก่อนหน้าเอกสารนี้:** แพลตฟอร์มเทคนิคพร้อม (~85%) แต่โอกาสพัฒนาพนักงานสำเร็จในสภาพปัจจุบัน
อยู่ที่ ~20-30% เพราะไม่มีกลไกบังคับเรียนเลยแม้แต่จุดเดียว และคอร์สที่มีไม่ตรงแผนกกับพนักงานจริงสักคน

เอกสารนี้แปลข้อสรุปนั้นเป็น **แผนงานที่ทำได้จริงเรียงตามลำดับก่อน-หลัง** พร้อมเหตุผลว่าทำไมต้องเรียงแบบนี้

---

## หลักการเรียงลำดับ

งานทั้งหมด**มีลำดับก่อน-หลังที่บังคับกันอยู่** ห้ามข้ามลำดับ เพราะ:
- ตั้งค่าบังคับเรียน (mandatory rule) **ก่อน** แก้การจับคู่แผนก↔คอร์ส → จะบังคับผิดคน ผิดวิชา
- สร้างคอร์สใหม่ **ก่อน** เชื่อมคนเข้า org_unit → ไม่รู้จะ requirement ให้ใคร
- เปิด reporting **ก่อน** มีข้อมูล completion จริง → dashboard จะว่างเปล่า ไม่มีประโยชน์

ดังนั้นแผนนี้แบ่งเป็น 5 phase ที่ต้องทำ**ตามลำดับ** (ยกเว้น Phase 4 ที่ขนานได้)

---

## Phase 0 — แก้จุดที่บล็อกทุกอย่าง (เป้าหมาย: 1-2 วันทำการ)

จุดร่วมของปัญหาทั้งหมดคือ **department taxonomy สองชุดไม่ตรงกัน**: คอร์สที่มี target `Dev/Engineer/Sales/Presales/Support`
แต่พนักงานจริง 52 คนอยู่ใน `Sustainability, R&D, Marketing, Sales&Business, Solution, Governance, Project Delivery,
Accounting, Professional Service, Finance & Budgeting` — คนละชุดกันเลย ทุก feature ที่ key ด้วย department (mandatory
rule, org_unit_course_requirements, recommendation) จึงใช้งานไม่ได้จนกว่าจะแก้จุดนี้ก่อน

### 0.1 Sync targetAudience ของ 20 คอร์สที่มีอยู่ให้ตรงแผนกจริง

ตรวจก่อนว่าคอร์สแต่ละวิชาเนื้อหาตรงกับแผนกไหนจริง (ไม่ใช่ map ทุกวิชาให้ทุกแผนก) แล้ว:

```sql
-- ตัวอย่าง: ถ้าคอร์ส PDPA/GDPR (courseId 27) เกี่ยวข้องกับ Governance ด้วย
UPDATE course_meta SET "targetAudience" = 'Engineer,Governance,Solution'
  WHERE "courseId" = '27';
```

ทำผ่าน `PATCH /courses/:id` (มี endpoint อยู่แล้ว) หรือ SQL ตรง — ไฟล์ที่เกี่ยวข้อง:
`backend/src/courses/course-meta.entity.ts`, `backend/src/courses/courses.module.ts`

### 0.2 เชื่อม user_org_units ให้ครบ (ตอนนี้ 3/52 คน)

```sql
-- ตรวจก่อนว่า org_units table มี unit ไหนตรงกับแผนกไหนบ้าง แล้ว insert ให้ครบ 52 คน
SELECT id, name FROM org_units ORDER BY name;
SELECT "userId", department FROM user_department WHERE "userId" NOT IN (SELECT "userId" FROM user_org_units);
```

**เกตก่อนไป Phase 1:** query `SELECT department, count(*) FROM user_department GROUP BY department` แล้วเทียบ
`SELECT unnest(string_to_array("targetAudience",',')) FROM course_meta` — ต้องเห็นแผนกที่มีคนซ้อนทับกับแผนกที่มีคอร์ส
อย่างน้อย 1 คู่ ถ้ายัง 0 คู่เหมือนตอนวิเคราะห์ ห้ามไป Phase 1

---

## Phase 1 — เนื้อหา: ปิด gap แผนกที่มีคนแต่ไม่มีวิชา (เป้าหมาย: 1-2 สัปดาห์)

เรียงลำดับสร้างคอร์สใหม่ตาม **headcount จริงจากมากไปน้อย** (ROI สูงสุดก่อน):

| ลำดับ | แผนก | คนจริง | สถานะคอร์สตอนนี้ |
|---|---|---|---|
| 1 | Sustainability (HR/L&D/Talent) | 10 | ไม่มีเลย |
| 2 | Research & Development | 9 | ไม่มีเลย |
| 3 | Marketing | 8 | ไม่มีเลย |
| 4 | Sales & Business | 6 | มีวิชา "Sales" แต่ชื่อแผนกไม่ตรง (แก้ที่ 0.1 ก่อน) |
| 4 | Solution | 6 | ไม่มีเลย |
| 6 | Governance | 4 | มีวิชาที่เนื้อหาใกล้เคียง (PDPA/Compliance) แค่ retarget ก็พอ ไม่ต้องสร้างใหม่ |
| 7 | Project Delivery | 3 | ไม่มีเลย |
| 8 | Accounting / Finance & Budgeting | 2+2 | ไม่มีเลย |
| 9 | Professional Service | 2 | ไม่มีเลย |

**อย่าสร้างวิชาให้แผนกที่ยังไม่มีคนตั้งค่าเลย** (ตามที่ GAP_ANALYSIS เตือนไว้แล้ว) — เช็คกับ HR ก่อนว่ามี headcount จริง

### 1.2 เติม explanation ให้ครบ 527/527 ข้อ ที่ขาดอยู่ตอนนี้

ทุกข้อไม่มีคำอธิบายเฉลยเลยสักข้อ (`showAnswersAfter=false` ทุกวิชาอยู่แล้วจึงยังไม่กระทบผู้เรียนตอนนี้ — แต่เป็นหนี้ที่
ต้องเคลียร์ก่อนเปิดฟีเจอร์นี้) ใช้ `lms-content-author` agent pipeline ที่มีอยู่แล้วในระบบ ไม่ต้องเขียนใหม่

**เกตก่อนไป Phase 2:** แต่ละแผนกใน Phase 1 table ต้องมีอย่างน้อย 1 คอร์สที่ targetAudience ตรงจริงแล้ว

---

## Phase 2 — เปิดกลไกบังคับเรียน (เป้าหมาย: 2-3 สัปดาห์, เริ่มได้ทันทีที่ Phase 1 เกตผ่าน)

นี่คือจุดที่กระทบตัวเลข "% สำเร็จ" มากที่สุด เพราะตอนนี้ mandatory_course_rule, mandatory_learning_rules,
learning_assignments **เป็น 0 แถวทั้งหมด** — ไม่มีอะไรบังคับใครเรียนเลยสักคน

### 2.1 Seed mandatory_course_rule ทีละแผนก (เริ่มจากแผนกที่มีคอร์สแล้ว)

```sql
INSERT INTO mandatory_course_rule (department, "courseId") VALUES
  ('Sustainability','<courseId ของวิชา HR/L&D>'),
  ('Governance','27'), ('Governance','33'), ('Governance','37');
```

### 2.2 ตั้งค่า mandatory_learning_rules ผ่าน admin UI จริง (ไม่ใช่ seed ตรง DB)

Field ที่ enforce จริงแล้ว: `departments[]`, `courseIds[]`, `deadlineDays`, `minPassScore`,
`notifyManagerOnOverdue` — ตั้งจากหน้า admin (มี controller อยู่แล้ว: `mandatory-learning-rule.controller.ts`)
เริ่มจาก deadline ที่ยาวหน่อยก่อน (เช่น 60 วัน) เพื่อไม่ช็อกพนักงานรอบแรก

### 2.3 ทดสอบ notification/reminder ว่ายิงจริง

`notifications` table มีอยู่แล้วในสคีมา แต่ยังไม่เคยยืนยันว่า pipeline ยิงจริงเมื่อใกล้ deadline — ทดสอบ end-to-end
1 กรณีจริงก่อนเปิดใช้วงกว้าง (สร้าง mandatory rule deadline สั้นๆ กับ test user แล้วเช็คว่า notification เข้าจริง)

### 2.4 เปิดให้หัวหน้างานมอบหมายเรียนได้ (learning_assignments ตอนนี้ 0 แถว)

ตรวจว่า UI ฝั่ง manager มีหน้ากดมอบหมายแล้วหรือยัง (ตาม README ระบุว่า Moodle plugin ฝั่งนี้ยังไม่มี edit_form.php —
ให้เรียกผ่าน Custom API โดยตรงก่อน ถ้า frontend ยังไม่มีหน้า UI ให้ทำเป็นงานถัดไป)

**เกตก่อนไป Phase 3:** มีอย่างน้อย 1 mandatory rule ที่ active จริง และยืนยันแล้วว่า notification ยิงจริง 1 รอบ

---

## Phase 3 — เปิด Reporting/Insight ให้เป็นของจริง (ขนานกับ Phase 2 ได้)

ตอนนี้ Executive Dashboard, Skill Gap, AI content search **เป็น mock ทั้งหมด** — ผู้บริหารมองไม่เห็นภาพจริงว่าใคร
คืบหน้าไปถึงไหน ซึ่งจำเป็นมากขึ้นทันทีที่ Phase 2 เริ่มมีคนเรียนจริง

### 3.1 `dashboard.module.ts` → `getExecutiveSummary()` ต่อ query PostgreSQL จริงแทน mock
ตอนนี้รอ ETL job ที่ยังไม่มี — เริ่มจาก query ตรงบน `lms_reporting` DB ก่อนก็พอ ไม่ต้องรอทำ ETL เต็มรูปแบบ

### 3.2 `ai-assistant.service.ts` → `searchCourseContent()` ต่อ pgvector จริง
`netka-vector-db` container มีอยู่แล้วและ healthy — แค่ยังไม่ได้เชื่อม service เข้ากับมัน

### 3.3 ตั้ง KPI ที่จะติดตามหลัง Phase 1-3 เสร็จ
- Enrollment → Completion conversion rate (ตอนนี้ 0/90 เพราะเพิ่งเปิด — วัดใหม่หลัง Phase 2 ผ่านไปแล้วอย่างน้อย 30 วัน)
- Quiz pass rate ต่อคอร์ส
- % คนในแต่ละแผนกที่ผ่าน mandatory course ตาม deadline
- จำนวนใบประกาศที่ออกจริงต่อเดือน

**เกตก่อนไป Phase 4:** Executive Dashboard แสดงตัวเลขจริงอย่างน้อย 3 ตัวเมตริกข้างต้น

---

## Phase 4 — UX polish (ทำขนานได้ตลอด ไม่บล็อกอะไร)

ใช้ backlog ที่มีอยู่แล้วใน `NETKA_IMPROVEMENTS.md` เรียงตามตารางสรุปท้ายไฟล์นั้น (pagination บน dashboard,
จัดกลุ่ม admin sidebar, ปุ่มล้างตัวกรอง Executive, `useAsyncData` hook กลาง, aria-label) — ไม่มีอะไรบล็อก Phase 0-3
ทำแทรกเวลาว่างของทีมได้เลย ไม่ต้องรอคิว

---

## สรุปเป้าหมายเชิงตัวเลข

| หลัง Phase | โอกาสพัฒนาพนักงานสำเร็จ (ประเมิน) | เหตุผล |
|---|---|---|
| ปัจจุบัน (ก่อนเริ่มแผนนี้) | ~20-30% | ไม่มีการบังคับ, คอร์สไม่ตรงแผนกพนักงานจริงสักคน |
| หลัง Phase 0-1 | ~35-45% | คอร์สตรงแผนกจริงแล้ว แต่ยังสมัครใจ 100% |
| หลัง Phase 2 | ~60-70% | มีบังคับ+deadline+reminder จริง (compliance training ที่มี enforcement มักได้ completion 60-80% ตามมาตรฐานอุตสาหกรรม) |
| หลัง Phase 3 | ~70-80% | ผู้บริหารเห็นภาพจริง แก้ปัญหาได้ทันเวลาแทนรู้ตัวช้า |

**ก้าวแรกที่ควรทำวันนี้:** Phase 0.1 (sync targetAudience) — เป็น SQL/API call ระดับชั่วโมง แต่ปลดล็อกทุก phase ถัดไป
