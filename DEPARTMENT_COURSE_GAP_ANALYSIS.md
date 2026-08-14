# วิเคราะห์ช่องว่าง: โครงสร้างองค์กร vs. เนื้อหา/สิทธิ์การเรียนใน LMS

> เอกสารนี้สรุปจาก (1) ผังองค์กร Netka 2025 (V3.0.0, 20251113) (2) ข้อมูลจริงในตาราง
> `course_meta`, `quizzes`, `user_department`, `team_membership`, `mandatory_course_rule`,
> `mandatory_learning_rules` ของ `lms_reporting` DB ตรวจ ณ 2026-07-23
> วัตถุประสงค์: ให้ทีมพัฒนาเอาไปสร้าง/แก้ไขระบบต่อได้ทันทีโดยไม่ต้องสืบค้นซ้ำ

---

## 1. ผังองค์กรจริง (Netka Organization Chart 2025 V3.0.0)

```
Board of Directors
├─ Audit and Risk Management Committee ── Internal Auditor, Risk Management Working Group
├─ Executive Committee
├─ Nomination, Remuneration and Corporate Governance Committee
└─ Company Secretary

CEO (Mr. Charnchai J.)
├─ Strategy & Risk
├─ DPO (Data Protection Officer)
├─ IT Support
│
├─ CCO — Chief Commercial Officer (Mr. Jakkaret P.)
│   ├─ Marketing: Product Marketing, Branding, Acquisition, Creative
│   ├─ Solution: OpsTech/AITech, RegTech/ESGTech, Business Analyst
│   ├─ Sales & Business Development: Sales Domestic, Sales International, Sales Operation
│   └─ Project Delivery: Project Delivery
│
├─ CTO — Chief Technology Officer (Mr. Sukanin M.)
│   ├─ Research & Development: AIOps/ESG & GRC, ITSM & Data Privacy, Software Quality, UXUI
│   └─ Professional Service: Support
│
├─ CFO — Chief Financial Officer (Ms. Naruedee S.)
│   ├─ Accounting: Accounting
│   └─ Finance & Budgeting: Finance & Budgeting
│
└─ CGO — Chief Governance & Sustainability Officer (Mrs. Nipastraporn J.)
    ├─ Governance: Compliance, Legal
    └─ Sustainability: Human Resource Management, Talent Acquisition,
                        Learning Development, Process Improvement, Corporate Service
```

**หน่วยงานทั้งหมด (leaf-level, ไม่นับ Board/Committee):** 26 หน่วย

---

## 2. โครงสร้างข้อมูลปัจจุบันใน LMS (source of truth ในโค้ด)

### 2.1 `Department` enum (การจัดกลุ่มพนักงานสำหรับสิทธิ์/มอบหมายวิชา)
`backend/src/department/user-department.entity.ts:3,14`
```ts
export type Department = "Sales" | "Presales" | "Engineer" | "Support" | "Dev" | "Management" | "Executive";
```
เป็น Postgres `enum` จริง (column `user_department.department`) — การเพิ่มค่าใหม่ต้อง migration (`ALTER TYPE ... ADD VALUE`)

### 2.2 `CourseCategory` enum (หมวดหมู่วิชา — คนละความหมายกับ Department)
`frontend/lib/api.ts:123`
```ts
export type CourseCategory = "Product" | "Technical" | "Sales" | "Support" | "Management";
```
⚠️ **มีชื่อซ้ำกับ Department บางตัว (Sales/Support/Management) แต่เป็นคนละ enum คนละ column** — จุดที่มักสร้างความสับสนเวลาต่อยอด

### 2.3 `Course.targetAudience` — **free-text array, ไม่ผูกกับ enum ใดๆ**
`frontend/lib/api.ts:140` → `targetAudience?: string[]`
ปัจจุบันทุกวิชาใส่ค่าเดียวคือ `["Engineer"]` — เป็น string ธรรมดา ไม่ validate กับ Department enum เลย

### 2.4 `Course.visibility` + `visibleDepartments`
`frontend/lib/api.ts:154-155,158` — `visibility: "public" | "department"`, `visibleDepartments?: string[]`
ทุกวิชาปัจจุบัน `visibility = "public"` (มองเห็นได้ทุกคน ไม่ได้ล็อกด้วย department เลย)

### 2.5 `MandatoryCourseRule` (บังคับเรียนแบบ seed คงที่ ไม่มี UI)
`backend/src/department/mandatory-course-rule.entity.ts` — `(department: Department, courseId)` 1 แถวต่อ 1 คู่
**สถานะจริงใน DB: 0 แถว (ว่างเปล่า)**

### 2.6 `MandatoryLearningRule` (บังคับเรียนแบบ authoring ผ่าน admin UI)
`backend/src/department/mandatory-learning-rule.entity.ts`
Field ที่ใช้งานจริง: `departments[]`, `courseIds[]`, `deadlineDays`, `minPassScore`, `notifyManagerOnOverdue`
Field ที่บันทึกไว้แต่ยังไม่ enforce จริง: `positions[]`, `learningPaths[]`, `employeeTypes[]`, `recertifyMonths`, `notifyChannels[]`, ฯลฯ (ดู comment บรรทัด 11-15 ของไฟล์)
**สถานะจริงใน DB: 0 แถว (ว่างเปล่า)**

---

## 3. Inventory วิชา/ข้อสอบปัจจุบัน (16 วิชา, ตรวจ 2026-07-23)

| courseId | ชื่อ | Level | Prereq | ข้อสอบ | passScore | explanation ครบ? |
|---|---|---|---|---|---|---|
| 26 | หลักสูตรพื้นฐาน NDPP | 101 | - | 60 | 80 | ✅ ครบ 60/60 |
| 27 | PDPA, GDPR สำหรับวิศวกร | 101 | 26 | 60 | 80 | ❌ 0/60 |
| 28 | NDPP Modules | 101 | 27 | 60 | 80 | ❌ 0/60 |
| 29 | Tenant & โครงสร้างองค์กร | 201 | 28 | 60 | 80 | ❌ 0/60 |
| 30 | RoPA & Data Inventory | 201 | 29 | 60 | 80 | ❌ 0/60 |
| 31 | Privacy Policy/Notice/Cookie | 201 | 30 | 60 | 80 | ❌ 0/60 |
| 32 | Consent & Preference | 201 | 31 | 60 | 80 | ❌ 0/60 |
| 33 | DSR (คำร้องสิทธิเจ้าของข้อมูล) | 201 | 32 | 60 | 80 | ❌ 0/60 |
| 34 | DPIA & Mitigation | 301 | 33 | 60 | 80 | ❌ 0/60 |
| 35 | Incident/ข้อมูลรั่วไหล | 301 | 34 | 60 | 80 | ❌ 0/60 |
| 36 | Data Flow/Cross-Border | 301 | 35 | 60 | 80 | ❌ 0/60 |
| 37 | Compliance & Reporting | 301 | 36 | 60 | 80 | ❌ 0/60 |
| 38 | API & Integration | 401 | 37 | 60 | 80 | ❌ 0/60 |
| 39 | Security/Access Control | 401 | 38 | 60 | 80 | ❌ 0/60 |
| 40 | Solution Design & Certification | 501 | 39 | 60 | 80 | ❌ 0/60 |
| 42 | Diagnostic Pretest (Engineer) | 101 | - | 120 | 80 | ❌ 0/120 |

ทุกวิชา: `targetAudience=["Engineer"]`, `visibility="public"`, ไม่มี draft/need_review question ค้าง, `showAnswersAfter=false` ทุกวิชา (จึงยังไม่กระทบ user แม้ explanation หาย — แต่เป็นหนี้ทางเทคนิคที่ต้องเคลียร์ก่อนเปิดฟีเจอร์เฉลย)

---

## 4. ข้อมูลพนักงานจริงใน LMS (2026-07-23)

`user_department` (มีคนตั้งค่าแผนกไว้จริง):

| Department | จำนวนคน |
|---|---|
| Engineer | 3 |
| Sales | 3 |
| Management | 2 |
| Executive | 1 |

`team_membership.position` ที่พบจริง: `Engineer, Engineering Team Lead, Senior Engineer, Sales Supervisor, Sales Executive, Officer`

**Presales, Support, Dev** (3 จาก 7 ค่าใน enum) — **ไม่มีพนักงานคนไหนถูกตั้งค่าอยู่เลยแม้แต่คนเดียว** ทั้งที่ enum มีให้เลือก

---

## 5. Gap Analysis — mapping หน่วยงานจริง → Department enum ปัจจุบัน

| หน่วยงานจริง (จากผัง) | ควร map เป็น Department ใด | มีอยู่ใน enum ปัจจุบันไหม | มีวิชา NDPP ให้ไหม | มีคนตั้งค่าใน user_department ไหม |
|---|---|---|---|---|
| DPO | ต้องมีค่าใหม่ `DPO` หรือ `Compliance` | ❌ ไม่มี | ❌ (ทั้งที่เนื้อหาตรงงานที่สุด) | ❌ |
| Governance/Legal, Compliance | ต้องมีค่าใหม่ `Compliance`/`Legal` | ❌ ไม่มี | ❌ (ตรงกับวิชา 27, 33, 37 มาก) | ❌ |
| R&D → ITSM & Data Privacy | ใกล้เคียง `Dev` แต่คนละงาน | ⚠️ มี `Dev` แต่ไม่มีคนตั้งค่า | ❌ | ❌ |
| Solution → RegTech/ESGTech | ต้องมีค่าใหม่ | ❌ ไม่มี | ❌ (RegTech ตรงกับ Regulatory Tech) | ❌ |
| Solution → OpsTech/AITech, Business Analyst | ใกล้เคียง `Presales`/`Dev` | ⚠️ มีแต่ไม่มีคนตั้งค่า | ❌ | ❌ |
| Sales & Biz Dev (Domestic/Intl/Operation) | `Sales` (มีอยู่แล้ว) | ✅ | ❌ | ✅ 3 คน |
| Marketing (Product Marketing, Branding, ฯลฯ) | ต้องมีค่าใหม่ `Marketing` | ❌ ไม่มี | ❌ | ❌ |
| Project Delivery | ต้องมีค่าใหม่ `ProjectDelivery` หรือใช้ `Dev` | ⚠️ | ❌ | ❌ |
| Professional Service → Support | `Support` (มีอยู่แล้ว) | ✅ | ❌ | ❌ (ไม่มีคนตั้งค่าเลย) |
| Accounting, Finance & Budgeting | ต้องมีค่าใหม่ `Finance` | ❌ ไม่มี | ❌ | ❌ |
| Sustainability (HR, Talent Acquisition, L&D, ฯลฯ) | ต้องมีค่าใหม่ `HR` | ❌ ไม่มี | ❌ | ❌ |
| Strategy & Risk | ต้องมีค่าใหม่ หรือ `Executive` | ⚠️ | ❌ | ❌ |
| IT Support | `Support` (มีอยู่แล้ว) | ✅ | ❌ | ❌ |
| Management (เจนเนอริก ไม่ตรงหน่วยงานใดในผัง) | คลุมหัวหน้างานข้ามสาย | ✅ มีอยู่แล้ว | ❌ | ✅ 2 คน |
| Executive (เจนเนอริก ไม่ตรง Board/Committee ตรงๆ) | ผู้บริหารระดับสูง | ✅ มีอยู่แล้ว | ❌ | ✅ 1 คน |

**สรุปตัวเลข**: จาก 26 หน่วยงานในผังจริง → มี **0 หน่วยงาน** ที่มีทั้ง (ก) Department รองรับตรงตัว (ข) มีคนตั้งค่าจริง (ค) มีวิชา NDPP target ถึง ครบทั้ง 3 เงื่อนไข

---

## 6. ข้อเสนอ Data Model ใหม่ (พร้อมให้ implement)

### 6.1 ขยาย `Department` enum (Migration ต้องทำ 2 จุด: entity + Postgres enum type)
เสนอเพิ่ม (ทับซ้อนกับ CourseCategory ให้น้อยที่สุด, ตั้งชื่อสั้นพอใช้เป็น enum):
```
Sales, Presales, Engineer, Support, Dev, Management, Executive,   -- เดิม 7 ค่า
Marketing, Solution, ProjectDelivery,                              -- ใต้ CCO ที่ยังไม่มี
RnD, ProfessionalService,                                          -- ใต้ CTO ที่ยังไม่มี (Support ใช้เดิมได้)
Finance,                                                           -- ใต้ CFO (Accounting + Finance&Budgeting รวมกัน)
Compliance, HR,                                                    -- ใต้ CGO (Governance/Legal, Sustainability)
DPO, StrategyRisk, ITSupport                                       -- ขึ้นตรง CEO
```
รวมเป็น 19 ค่า ครอบคลุมทุกหน่วยงานหลักในผัง (ไม่ลงลึกถึงระดับ sub-team เช่น "Sales Domestic" — ระดับนั้นควรอยู่ใน `position` ไม่ใช่ `department`)

ไฟล์ที่ต้องแก้พร้อมกันทุกจุด (Department type ถูก duplicate ไว้ 3 ที่ — ควร refactor ให้ import จากที่เดียวด้วย):
- `backend/src/department/user-department.entity.ts` (บรรทัด 3, 14)
- `backend/src/department/mandatory-course-rule.entity.ts` (บรรทัด 13, ใช้ import จากไฟล์ข้างบนอยู่แล้ว — แก้ที่เดียวพอ)
- `frontend/lib/api.ts` (บรรทัด 160)
- Migration: `ALTER TYPE user_department_department_enum ADD VALUE 'Marketing'` (ทำทีละค่า, Postgres ไม่รองรับเพิ่มหลายค่าใน transaction เดียวก่อน 12; เช็คเวอร์ชัน Postgres ที่ใช้จริงคือ 16 จึงทำได้ในเงื่อนไขปกติ — ต้อง commit ก่อนใช้ค่าใหม่ในคำสั่งเดียวกัน)

### 6.2 แก้ `targetAudience` ของวิชา NDPP ที่มีอยู่ 16 วิชา
เพิ่มกลุ่มเป้าหมายที่เนื้อหาตรงงานจริง (ไม่ใช่แค่ Engineer):
```
targetAudience: ["Engineer", "DPO", "Compliance", "RnD"]   -- อย่างน้อยสำหรับวิชา 27 (PDPA/GDPR), 33 (DSR), 37 (Compliance)
```
ทำผ่าน `PATCH /courses/:id` หรือ SQL UPDATE ตรงบน `course_meta.targetAudience` (เป็น text column เก็บ comma-list ตาม entity)

### 6.3 Seed `MandatoryCourseRule` สำหรับ Engineer เป็นอันดับแรก
ตาราง 0 แถวตอนนี้ — เสนอ seed อย่างน้อย:
```sql
INSERT INTO mandatory_course_rule (department, "courseId") VALUES
  ('Engineer','26'), ('Engineer','27'), ('Engineer','28'); -- 101 series บังคับทุกคน
```

### 6.4 สร้างวิชาใหม่ตามลำดับความสำคัญ (เรียงตาม "มีคนอยู่แล้ว" ก่อน)
1. **Sales** (มี 3 คนแล้ว, 0 วิชา) — เช่น "การนำเสนอ NDPP ให้ลูกค้า", "Sales Process & CRM"
2. **Management** (มี 2 คนแล้ว) — Leadership/People Management พื้นฐาน
3. **Executive** (มี 1 คนแล้ว) — ภาพรวมกลยุทธ์/governance
4. **DPO / Compliance** (0 คนตอนนี้ แต่เนื้อหาซ้ำกับ NDPP อยู่แล้ว — ทำได้เร็วสุดแค่ retarget วิชาเดิม ไม่ต้องสร้างใหม่)
5. Marketing, Finance, HR, R&D, Solution, Project Delivery — priority ต่ำกว่าเพราะยังไม่มีพนักงานตั้งค่าไว้ในระบบเลยสักคน (ต้องเช็คกับ HR ก่อนว่ามีคนจริงในหน่วยงานเหล่านี้หรือยัง)

---

## 7. Checklist สำหรับทีมพัฒนา (ทำตามลำดับ)

- [ ] ตัดสินใจ final list ของ Department enum ใหม่ร่วมกับ HR/ผู้บริหาร (ใช้หัวข้อ 6.1 เป็น draft)
- [ ] เขียน migration เพิ่มค่า enum ใน Postgres + อัปเดต TypeScript type ทั้ง 2 ฝั่ง (backend entity, frontend `api.ts`)
- [ ] Refactor ให้ `Department` type มี single source of truth (ตอนนี้ duplicate ข้าม backend/frontend)
- [ ] อัปเดต `targetAudience` ของวิชา 26-40, 42 ที่มีอยู่ ตามตาราง 6.2
- [ ] Seed `mandatory_course_rule` อย่างน้อยสำหรับ Engineer (0 แถว → มีจริง)
- [ ] ให้ HR ยืนยัน headcount จริงของแต่ละหน่วยงานใหม่ ก่อนเริ่มผลิตเนื้อหาวิชาใหม่ (จะได้ไม่ผลิตวิชาให้หน่วยงานที่ยังไม่มีคนใช้งานจริง)
- [ ] เติม `explanation` ให้ครบทุกข้อใน 15 วิชาที่ยังขาด (27-40, 42) ก่อนเปิด `showAnswersAfter`
- [ ] วางแผนสร้างวิชาใหม่ตามลำดับ priority ในหัวข้อ 6.4
