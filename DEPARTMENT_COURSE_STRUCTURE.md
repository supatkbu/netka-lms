# โครงสร้าง Database: รายวิชาต่อแผนก + เนื้อหาภายใน/ภายนอก

> สืบเนื่องจาก `DEPARTMENT_COURSE_GAP_ANALYSIS.md` (ตรวจ 2026-07-23) — เอกสารนี้บันทึกสิ่งที่ implement จริงแล้วใน
> `lms_reporting` DB ตามผังองค์กร Netka 2025 (V3.0.0) และโมเดลข้อมูลใหม่สำหรับวิชาที่มาจากข้างนอกบริษัท (Docker,
> Database, Elasticsearch, PDPA, GDPR, Network พื้นฐาน, VS Code, DevOps, บัญชี, การเงิน, การตลาด, หลักการขาย,
> การเจรจาต่อรอง, การจบโปรเจค, PM/PMO ฯลฯ)

## 1. สิ่งที่แก้ไขจริงในโค้ด/DB (2026-07-23)

### 1.1 `Department` — single source of truth
เดิม type `Department` ถูก copy มือไว้ **8 จุด** (entity enum 3 ที่, controller `IsIn` validator 3 ที่, `DEPARTMENTS`
const อีก 3 ที่ — บางไฟล์ import กันเองแล้ว) ตอนนี้รวมเป็นไฟล์เดียว:

```
backend/src/department/departments.ts   ← DEPARTMENTS array + Department type (source of truth)
```

ทุกไฟล์อื่น (`user-department.entity.ts`, `mandatory-course-rule.entity.ts`,
`product-training-requirement.entity.ts`, `department.controller.ts`, `dashboard.module.ts`,
`library.controller.ts`, `mandatory-learning-rule.controller.ts`) import จากที่นี่แทนการ hardcode ซ้ำ —
`frontend/lib/api.ts` คนละ build จึงยัง mirror ค่าด้วยมือ (คอมเมนต์กำกับไว้ให้ sync คู่กัน)

ค่า enum ขยายจาก 7 → **18 ค่า** ครอบคลุมทุกหน่วยงานหลักในผัง (migration ผ่าน TypeORM `synchronize`, ยืนยันแล้วว่า
ข้อมูลเดิมใน `user_department` — Sales 3, Management 2, Executive 1, Engineer 3 คน — ไม่หาย):

| Department value | หน่วยงานจริงในผัง | สังกัด |
|---|---|---|
| `Sales` | Sales Domestic/International/Operation | CCO → Sales & Biz Dev |
| `Presales` | (คงไว้ตามเดิม ยังไม่มีคนตั้งค่า) | — |
| `Engineer` | ทีมวิศวกร | — |
| `Support` | IT Support (งาน helpdesk ทั่วไป) | CEO |
| `Dev` | (คงไว้ตามเดิม) | — |
| `Management` | หัวหน้างานข้ามสาย (generic) | — |
| `Executive` | ผู้บริหารระดับสูง (generic) | — |
| `Marketing` | Product Marketing, Branding, Acquisition, Creative | CCO |
| `Solution` | OpsTech/AITech, RegTech/ESGTech, Business Analyst | CCO |
| `ProjectDelivery` | Project Delivery | CCO |
| `RnD` | AIOps/ESG & GRC, ITSM & Data Privacy, Software Quality, UXUI | CTO |
| `ProfessionalService` | Support (แยกจาก IT Support ทั่วไป) | CTO |
| `Finance` | Accounting + Finance & Budgeting | CFO |
| `Compliance` | Governance (Compliance, Legal) | CGO |
| `HR` | Sustainability (HR, Talent Acquisition, L&D, Process Improvement, Corporate Service) | CGO |
| `DPO` | Data Protection Officer | CEO |
| `StrategyRisk` | Strategy & Risk | CEO |
| `ITSupport` | IT Support (ขึ้นตรง CEO ตามผัง — คนละแถวกับ `Support`) | CEO |

ระดับ sub-team (เช่น "Sales Domestic", "AIOps/ESG & GRC") **ไม่ได้ลงเป็น Department** — เก็บใน
`TeamMembership.position` (free text) แทน ตามข้อเสนอเดิมในเอกสาร gap analysis

### 1.2 `CourseMeta` — วิชาภายใน vs. ภายนอก
เพิ่ม 4 คอลัมน์ใหม่ใน `course_meta` (`backend/src/courses/course-meta.entity.ts`):

| Column | ชนิด | ความหมาย |
|---|---|---|
| `origin` | enum `"internal" \| "external"` (default `"internal"`) | หลักสูตร Netka เอง (NDPP/NLG/NSDX) vs. เนื้อหาที่ curate มาจากข้างนอก |
| `provider` | text, nullable | ชื่อแหล่งที่มาจริง เช่น `"Netka Academy"`, `"Coursera"`, `"Udemy"`, `"LinkedIn Learning"`, หรือแผนกภายในที่บันทึกคลิป (เช่น `"Internal SME - Finance"`) |
| `externalUrl` | text, nullable | ลิงก์จริงเมื่อ `origin = "external"` |
| `topics` | text[] (simple-array), nullable | แท็กหัวข้อทั่วไป แบบ free-form ไม่ผูก enum — เช่น `Docker`, `Database`, `Elasticsearch`, `PDPA`, `GDPR`, `Networking`, `VSCode`, `DevOps`, `Accounting`, `Finance`, `Marketing`, `Sales`, `Negotiation`, `ProjectManagement`, `PMO` |

`topics` ตั้งใจไม่ทำเป็น enum เพราะรายการเปิดกว้างและจะเพิ่มเรื่อยๆ ตามที่ทีมต่างๆ ขอ (ต่างจาก `tag` ที่ยังคงหมายถึง
รหัสผลิตภัณฑ์ของ Netka เอง เช่น NDPP/NLG/NSDX เท่านั้น — อย่าสับสนสองฟิลด์นี้)

วิชาที่มีอยู่เดิมทั้ง 16 รายการ ตอนนี้ `origin = 'internal'` ทั้งหมด (ค่า default ทำงานถูกต้อง ตรวจแล้วหลัง sync)

**หมายเหตุสถาปัตยกรรม**: แม้ `origin = "external"` วิชานั้นก็ยังต้องมี Moodle course shell จริงเหมือนวิชาภายใน (ผ่าน
`CoursesService.create()`) เพื่อให้ enrollment/progress/certificate ที่มีอยู่แล้วทำงานได้โดยไม่ต้องแก้ระบบเพิ่ม — สิ่งที่
ต่างคือ lesson ข้างในมักมีแค่ 1 บทที่เป็น `ContentFile.externalLink` (ฟีเจอร์นี้มีอยู่แล้วในระบบ ไม่ต้องสร้างใหม่) แทน
การอัปโหลดไฟล์จริงเข้า MinIO ส่วน `origin`/`provider`/`externalUrl`/`topics` ใน `course_meta` มีไว้บอกว่า "วิชานี้ไม่ใช่
ของ Netka เอง" ให้ catalog/รายงานกรองแยกได้

### 1.3 Seed จริงที่ทำแล้ว
```sql
INSERT INTO mandatory_course_rule (department, "courseId") VALUES
  ('Engineer','26'), ('Engineer','27'), ('Engineer','28');   -- 101 series บังคับ Engineer

UPDATE course_meta SET "targetAudience" = 'Engineer,DPO,Compliance,RnD'
  WHERE "courseId" IN ('27','33','37');                       -- PDPA/GDPR, DSR, Compliance & Reporting
```

## 2. แผนที่หัวข้อวิชาต่อแผนก (สำหรับทีมผลิตเนื้อหา — ยังไม่ได้สร้างวิชาจริง)

ตารางนี้แปลงคำขอ "Docker, database, Elasticsearch, PDPA, GDPR, basic network, VS Code, DevOps, บัญชี, การเงิน,
การตลาด, หลักการขาย, การเจรจาต่อรอง, การจบโปรเจค, PM, PMO" ให้ตรงแผนกจริง พร้อมระบุว่าควรผลิตเอง (`internal`) หรือหา
จากภายนอกมาก่อน (`external`, เร็วกว่า — ใช้ `provider`/`externalUrl` ได้ทันทีโดยไม่ต้องรอทีมผลิตสื่อ):

| Department | หัวข้อที่ควรมี | แนะนำ origin |
|---|---|---|
| `Engineer` / `RnD` | Docker, Database พื้นฐาน, Elasticsearch, Network พื้นฐาน, VS Code, DevOps | `external` ก่อน (คอร์สมาตรฐานอุตสาหกรรม หาซื้อ/หา free course ได้เร็วกว่าเขียนเอง) แล้วค่อยเสริม `internal` เฉพาะส่วนที่ผูกกับ workflow ของ Netka |
| `DPO` / `Compliance` | PDPA, GDPR (ใช้วิชา NDPP เดิม 27/33/37 ที่เพิ่ง retarget ไปแล้ว) | `internal` (มีอยู่แล้ว) |
| `Finance` | บัญชีพื้นฐาน, การเงิน/งบประมาณ | `external` |
| `Marketing` | หลักการตลาด, Branding | `external` |
| `Sales` / `Solution` | หลักการขาย, การเจรจาต่อรอง (negotiation), การนำเสนอ NDPP ให้ลูกค้า | หลักการขาย/เจรจา = `external`; การนำเสนอ NDPP = `internal` (เนื้อหาเฉพาะ Netka) |
| `ProjectDelivery` / `Management` | การจบโปรเจค (project closing), PM, PMO | `external` (methodology มาตรฐาน เช่น PMBOK) ผสม `internal` (case study โปรเจคจริงของ Netka) |
| `HR` | Leadership, Talent Development | `external` |

**ลำดับความสำคัญยังอิงจากหัวข้อ 6.4 ของ `DEPARTMENT_COURSE_GAP_ANALYSIS.md` เดิม** — แผนกที่มีคนตั้งค่าใน
`user_department` แล้วจริง (Sales 3, Management 2, Executive 1, Engineer 3) ควรได้วิชาก่อนแผนกที่ enum เพิ่งเปิดใหม่
แต่ยังไม่มีพนักงานคนไหนตั้งค่าอยู่เลย (Marketing, Finance, HR, RnD, Solution, ProjectDelivery, Compliance, DPO,
StrategyRisk, ITSupport, ProfessionalService) — ควรเช็คกับ HR ก่อนผลิตเนื้อหาให้แผนกที่ยังไม่มีคนใช้งานจริง

## 3. Checklist ที่ยังไม่ทำ (follow-up)

- [ ] สร้าง admin UI ให้เลือก `origin`/`provider`/`externalUrl`/`topics` ตอนสร้างวิชา (ตอนนี้รับได้แล้วที่ backend
      `POST /courses`, ฝั่ง frontend ยัง**ไม่มี** ฟอร์มกรอกฟิลด์เหล่านี้ — ต้องแก้ `admin/new-course/page.tsx`)
- [ ] เพิ่ม endpoint แก้ไข metadata วิชาที่มีอยู่แล้ว (ตอนนี้มีแค่ `/status`, `/review`, `/visibility` — ยังไม่มีทาง
      PATCH `origin`/`provider`/`topics` ของวิชาเก่าผ่าน API ต้องแก้ตรง DB)
- [ ] ให้ HR ยืนยัน headcount จริงของ 11 แผนกใหม่ ก่อนเริ่มผลิต/จัดซื้อคอร์สให้แผนกเหล่านั้น
- [ ] เติม `explanation` ให้ครบทุกข้อใน 15 วิชาที่ยังขาด (ค้างจาก gap analysis เดิม ไม่เกี่ยวกับงานนี้โดยตรง)
