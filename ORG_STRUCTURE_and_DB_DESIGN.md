# Netka LMS — Org Structure & Database Design

> เอกสารนี้คือไฟล์ `ORG_STRUCTURE_and_DB_DESIGN.md` ที่ `lesson/NDPP/NDPP_DB_และโครงสร้างองค์กรจริง.md` อ้างอิงไว้แต่ยังไม่เคยถูกสร้างจริง
> เขียนขึ้นจากผังองค์กร Netka 2025 (V3.0.0, issue 20251113) ที่ผู้ใช้แนบมาโดยตรง ผนวกกับสคีมาจริงที่ `lms_reporting`
> (Postgres 16) รันอยู่แล้วตาม `netka-lms-db-schema-for-chatgpt.md` และช่องว่างที่ระบุไว้ใน
> `DEPARTMENT_COURSE_GAP_ANALYSIS.md` (department enum แบน 18 ค่า ไม่ตรงกับผังองค์กรจริงที่มีลำดับชั้น)

## 0. ปัญหาที่เอกสารนี้แก้

`backend/src/department/departments.ts` เก็บ `Department` เป็น enum แบน 18 ค่า ไม่มีลำดับชั้น (Marketing, Solution,
Sales ฯลฯ อยู่ระดับเดียวกันหมด) และระดับ sub-team (เช่น "Sales Domestic") ถูกโยนลง `position` เป็น free text ที่ไม่
validate กับอะไรเลย เอกสาร gap analysis เดิมเสนอ "ขยาย enum" เป็นทางแก้ระยะสั้น แต่การขยาย enum ไม่แก้ปัญหาเชิงโครงสร้าง
(เพิ่มค่าต้อง migration ทุกครั้ง, ไม่เก็บลำดับชั้นจริง, query "ทุกคนใต้ CCO" ทำไม่ได้ตรงๆ)

เอกสารนี้เสนอ **`org_unit`** — ตารางเดียวที่เก็บผังองค์กรทั้งหมดแบบ self-referencing tree ตรงตามผังจริงทุกระดับ (Board →
Division → Department → Team) แทน enum แบน พร้อมตารางบังคับเรียนที่ผูกกับ org_unit จริง (`org_unit_course_requirement`)
แทน `mandatory_course_rule` / `mandatory_learning_rules` / `course_meta.targetAudience` ที่ทับซ้อนกันอยู่ 3 จุดในระบบเดิม

**ของเดิมไม่ถูกลบ** — schema นี้อยู่คู่ขนานกับของเดิมระหว่างเปลี่ยนผ่าน ผูกกันผ่าน `department_enum_org_unit_map` (เก่า→ใหม่)
และ `course.moodle_course_id` (ใหม่→Moodle courseId เดิม) ดูหัวข้อ 5

---

## 1. ผังองค์กรจริง → `org_unit` tree

อ้างอิงจากผังองค์กร Netka 2025 V3.0.0 (Board of Directors → CEO → CCO/CTO/CFO/CGO) ที่ผู้ใช้แนบมา:

```
BOD (Board of Directors)
├─ AUDIT-RISK-COMM (Audit and Risk Management Committee)
│   ├─ INT-AUDIT (Internal Auditor)
│   └─ RISK-WG (Risk Management Working Group)
├─ EXEC-COMM (Executive Committee)
├─ NOM-REM-GOV-COMM (Nomination, Remuneration and Corporate Governance Committee)
├─ COMPANY-SEC (Company Secretary)
└─ CEO (Mr. Charnchai J.)
    ├─ STRATEGY-RISK (Strategy & Risk)
    ├─ DPO (Data Protection Officer)
    ├─ IT-SUPPORT (IT Support)
    ├─ CCO — Chief Commercial Officer (Mr. Jakkaret P.)
    │   ├─ MKT — Marketing
    │   │   ├─ MKT-PRODUCT (Product Marketing)
    │   │   ├─ MKT-BRANDING (Branding)
    │   │   ├─ MKT-ACQUISITION (Acquisition)
    │   │   └─ MKT-CREATIVE (Creative)
    │   ├─ SOL — Solution
    │   │   ├─ SOL-OPSTECH (OpsTech / AITech)
    │   │   ├─ SOL-REGTECH (RegTech / ESGTech)
    │   │   └─ SOL-BA (Business Analyst)
    │   ├─ SALES-BD — Sales & Business Development
    │   │   ├─ SALES-DOM (Sales Domestic)
    │   │   ├─ SALES-INTL (Sales International)
    │   │   └─ SALES-OPS (Sales Operation)
    │   └─ PROJ-DELIVERY (Project Delivery)
    ├─ CTO — Chief Technology Officer (Mr. Sukanin M.)
    │   ├─ RND — Research & Development
    │   │   ├─ RND-AIOPS (AIOps, ESG & GRC)
    │   │   ├─ RND-ITSM (ITSM & Data Privacy)
    │   │   ├─ RND-SQA (Software Quality)
    │   │   └─ RND-UXUI (UX/UI)
    │   └─ PS — Professional Service
    │       └─ PS-SUPPORT (Support)
    ├─ CFO — Chief Financial Officer (Ms. Naruedee S.)
    │   ├─ ACCOUNTING (Accounting)
    │   └─ FIN-BUDGET (Finance & Budgeting)
    └─ CGO — Chief Governance & Sustainability Officer (Mrs. Nipastraporn J.)
        ├─ GOV — Governance
        │   ├─ GOV-COMPLIANCE (Compliance)
        │   └─ GOV-LEGAL (Legal)
        └─ SUSTAIN — Sustainability
            ├─ SUSTAIN-HR (Human Resource Management)
            ├─ SUSTAIN-TALENT (Talent Acquisition)
            ├─ SUSTAIN-LEARNDEV (Learning Development)
            ├─ SUSTAIN-PROCESS (Process Improvement)
            └─ SUSTAIN-CORPSVC (Corporate Service)
```

**หมายเหตุ:** รหัส `RND-ITSM`, `PS-SUPPORT`, `SOL`, `SALES-BD`, `GOV` ในต้นไม้ข้างบน **ตรงกับรหัสที่
`NDPP_DB_และโครงสร้างองค์กรจริง.md` ใช้อ้างอิงไปแล้ว** — ตั้งใจให้ตรงกัน เพื่อให้ SQL ตัวอย่างในเอกสารนั้น (หัวข้อ 3, 4) รันกับ
schema นี้ได้ทันทีโดยไม่ต้องแก้รหัส

ชื่อหัวหน้าสายงาน (Mr. Jakkaret P. ฯลฯ) **ไม่ได้เก็บเป็นข้อมูลถาวรใน schema** — เก็บแค่ `head_title` (ตำแหน่ง ไม่ใช่ชื่อคน)
เพราะชื่อคนเปลี่ยนบ่อยกว่าตำแหน่ง และการผูกกับพนักงานจริงควรทำผ่าน `user_org_unit` (หัวข้อ 3) ไม่ใช่คอลัมน์ตายตัว

---

## 2. DDL — ตารางใหม่ทั้งหมด (Postgres 16, พร้อมรันจริง)

```sql
-- ============================================================
-- ENUM TYPES ใหม่
-- ============================================================

CREATE TYPE org_unit_type_enum AS ENUM ('board', 'committee', 'division', 'department', 'team');
CREATE TYPE requirement_type_enum AS ENUM ('mandatory', 'recommended');
CREATE TYPE case_study_confidentiality_enum AS ENUM ('public', 'internal', 'restricted');
-- course_level_enum ('101'..'501') มีอยู่แล้วใน schema เดิม — reuse ตัวเดิม ไม่สร้างซ้ำ

-- ============================================================
-- TABLES
-- ============================================================

-- ผังองค์กรทั้งหมด แบบ self-referencing tree — 1 แถวต่อ 1 หน่วยงาน ทุกระดับ
CREATE TABLE org_unit (
  org_unit_id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code                varchar(30) NOT NULL UNIQUE,      -- เช่น 'RND-ITSM', 'SALES-BD', 'CCO'
  name_en             varchar NOT NULL,
  name_th             varchar,
  unit_type           org_unit_type_enum NOT NULL,
  parent_org_unit_id  uuid REFERENCES org_unit(org_unit_id),
  head_title          varchar,                          -- ตำแหน่งหัวหน้าสายงาน เช่น 'Chief Technology Officer' (ไม่ผูกชื่อคน)
  is_active           boolean NOT NULL DEFAULT true,
  effective_from      date NOT NULL DEFAULT CURRENT_DATE,
  created_at          timestamp NOT NULL DEFAULT now(),
  updated_at          timestamp NOT NULL DEFAULT now()
);
CREATE INDEX idx_org_unit_parent ON org_unit(parent_org_unit_id);
CREATE INDEX idx_org_unit_type ON org_unit(unit_type);

-- พนักงานผูกกับ org_unit จริง (แทนที่ user_department.department enum แบน ระยะยาว)
CREATE TABLE user_org_unit (
  user_org_unit_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId"            varchar NOT NULL,                 -- มาจาก Keycloak เหมือน user_department เดิม
  org_unit_id         uuid NOT NULL REFERENCES org_unit(org_unit_id),
  "position"          varchar,                          -- ตำแหน่งย่อย free text เช่น "Senior Engineer"
  is_primary          boolean NOT NULL DEFAULT true,     -- เผื่อ matrix org ในอนาคต (คนเดียวหลาย org_unit)
  started_at          date NOT NULL DEFAULT CURRENT_DATE,
  ended_at            date,
  UNIQUE ("userId", org_unit_id)
);
CREATE INDEX idx_user_org_unit_user ON user_org_unit("userId");

-- ตาราง bridge ชั่วคราว: department_enum เดิม (18 ค่า) → org_unit ใหม่ ใช้ระหว่าง migrate เท่านั้น
CREATE TABLE department_enum_org_unit_map (
  department          department_enum PRIMARY KEY,      -- ค่าจาก backend/src/department/departments.ts
  org_unit_id          uuid REFERENCES org_unit(org_unit_id),
  needs_confirmation    boolean NOT NULL DEFAULT false,   -- true = ผู้เขียนเดาจากชื่อ ยังไม่ยืนยันกับ HR
  note                  text,
  mapped_at             timestamp NOT NULL DEFAULT now()
);

-- ผลิตภัณฑ์ของ Netka — ต้นทางของ course และ case_study
CREATE TABLE product (
  product_id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code                varchar(30) NOT NULL UNIQUE,       -- 'NDPP', 'NLG', 'NSDX', ...
  name                 varchar NOT NULL,
  description           text,
  owner_org_unit_id     uuid REFERENCES org_unit(org_unit_id),  -- ทีมเจ้าของผลิตภัณฑ์ตัวจริง
  status                varchar NOT NULL DEFAULT 'active', -- 'active' | 'deprecated'
  created_at            timestamp NOT NULL DEFAULT now()
);

-- รายวิชา — ผูกกับ product และ org_unit (ผ่าน requirement table) แทนการฝัง targetAudience เป็น text
CREATE TABLE course (
  course_id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code                  varchar(30) NOT NULL UNIQUE,      -- 'NDPP101', 'NDPP201', ...
  title                 varchar NOT NULL,
  level                 course_level_enum NOT NULL DEFAULT '101',
  product_id            uuid REFERENCES product(product_id),
  pass_score            integer NOT NULL DEFAULT 70,
  prerequisite_course_id uuid REFERENCES course(course_id),
  duration_hours        integer,
  status                varchar NOT NULL DEFAULT 'draft',  -- draft/review/ready/published/needs_revision
  moodle_course_id      varchar,                           -- bridge → course_meta."courseId" เดิม (ดูหัวข้อ 5.1)
  created_at            timestamp NOT NULL DEFAULT now(),
  updated_at            timestamp NOT NULL DEFAULT now()
);
CREATE INDEX idx_course_moodle ON course(moodle_course_id);
CREATE INDEX idx_course_product ON course(product_id);

-- "org_unit ไหน ต้องเรียน course ไหนบ้าง" — ทดแทน mandatory_course_rule + mandatory_learning_rules +
-- course_meta.targetAudience/visibleDepartments ที่ทับซ้อนกันอยู่ 3 จุดในระบบเดิม
CREATE TABLE org_unit_course_requirement (
  requirement_id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_unit_id           uuid NOT NULL REFERENCES org_unit(org_unit_id),
  course_id             uuid NOT NULL REFERENCES course(course_id),
  requirement_type      requirement_type_enum NOT NULL DEFAULT 'mandatory',
  deadline_days         integer NOT NULL DEFAULT 30,
  effective_from        date NOT NULL DEFAULT CURRENT_DATE,
  effective_to          date,
  notes                 text,
  created_by            varchar,
  created_at            timestamp NOT NULL DEFAULT now(),
  UNIQUE (org_unit_id, course_id, effective_from)
);
CREATE INDEX idx_ouc_org_unit ON org_unit_course_requirement(org_unit_id);
CREATE INDEX idx_ouc_course ON org_unit_course_requirement(course_id);

-- เคสจริงจากหน้างาน (เช่นไฟล์ที่มีอยู่แล้วใน D:\LMS\lesson\<product>\01_Manuals\...) ใช้เป็นเนื้อหาสอน
CREATE TABLE case_study (
  case_study_id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id             uuid REFERENCES product(product_id),
  related_course_id      uuid REFERENCES course(course_id),
  title                  varchar NOT NULL,
  incident_summary       text,
  root_cause              text,
  resolution              text,
  lesson_learned          text,
  source_org_unit_id      uuid REFERENCES org_unit(org_unit_id),
  confidentiality         case_study_confidentiality_enum NOT NULL DEFAULT 'internal',
  file_path               varchar,                        -- path ไฟล์ต้นทางจริง
  created_at              timestamp NOT NULL DEFAULT now()
);
```

---

## 3. Seed data — org_unit ครบทุกหน่วยงานจริงตามผัง (47 แถว)

Insert แบบ flat ก่อน (ยังไม่ผูก parent) แล้วค่อย UPDATE ผูก parent ทีละกลุ่มตาม code — อ่านง่ายกว่า nested CTE เวลามีหลาย
สิบแถว และแก้ทีหลังง่ายกว่าถ้าผังเปลี่ยน:

```sql
INSERT INTO org_unit (code, name_en, name_th, unit_type, head_title) VALUES
  ('BOD', 'Board of Directors', 'คณะกรรมการบริษัท', 'board', NULL),
  ('AUDIT-RISK-COMM', 'Audit and Risk Management Committee', 'คณะกรรมการตรวจสอบและบริหารความเสี่ยง', 'committee', NULL),
  ('EXEC-COMM', 'Executive Committee', 'คณะกรรมการบริหาร', 'committee', NULL),
  ('NOM-REM-GOV-COMM', 'Nomination, Remuneration and Corporate Governance Committee', 'คณะกรรมการสรรหา ค่าตอบแทน และกำกับดูแลกิจการ', 'committee', NULL),
  ('COMPANY-SEC', 'Company Secretary', 'เลขานุการบริษัท', 'department', 'Company Secretary'),
  ('INT-AUDIT', 'Internal Auditor', 'ผู้ตรวจสอบภายใน', 'team', NULL),
  ('RISK-WG', 'Risk Management Working Group', 'คณะทำงานบริหารความเสี่ยง', 'team', NULL),
  ('CEO', 'Office of the CEO', 'สำนักประธานเจ้าหน้าที่บริหาร', 'division', 'Chief Executive Officer'),
  ('STRATEGY-RISK', 'Strategy & Risk', 'กลยุทธ์และความเสี่ยง', 'department', NULL),
  ('DPO', 'Data Protection Officer', 'เจ้าหน้าที่คุ้มครองข้อมูลส่วนบุคคล', 'department', NULL),
  ('IT-SUPPORT', 'IT Support', 'ไอทีซัพพอร์ต', 'department', NULL),
  ('CCO', 'Chief Commercial Officer', 'สายงานพาณิชย์', 'division', 'Chief Commercial Officer'),
  ('CTO', 'Chief Technology Officer', 'สายงานเทคโนโลยี', 'division', 'Chief Technology Officer'),
  ('CFO', 'Chief Financial Officer', 'สายงานการเงิน', 'division', 'Chief Financial Officer'),
  ('CGO', 'Chief Governance & Sustainability Officer', 'สายงานกำกับดูแลและความยั่งยืน', 'division', 'Chief Governance & Sustainability Officer'),
  ('MKT', 'Marketing', 'การตลาด', 'department', NULL),
  ('SOL', 'Solution', 'โซลูชัน', 'department', NULL),
  ('SALES-BD', 'Sales & Business Development', 'ขายและพัฒนาธุรกิจ', 'department', NULL),
  ('PROJ-DELIVERY', 'Project Delivery', 'การส่งมอบโครงการ', 'department', NULL),
  ('MKT-PRODUCT', 'Product Marketing', 'การตลาดผลิตภัณฑ์', 'team', NULL),
  ('MKT-BRANDING', 'Branding', 'แบรนด์ดิ้ง', 'team', NULL),
  ('MKT-ACQUISITION', 'Acquisition', 'การหาลูกค้าใหม่', 'team', NULL),
  ('MKT-CREATIVE', 'Creative', 'ครีเอทีฟ', 'team', NULL),
  ('SOL-OPSTECH', 'OpsTech / AITech', 'โอปส์เทค/เอไอเทค', 'team', NULL),
  ('SOL-REGTECH', 'RegTech / ESGTech', 'เร็กเทค/อีเอสจีเทค', 'team', NULL),
  ('SOL-BA', 'Business Analyst', 'นักวิเคราะห์ธุรกิจ', 'team', NULL),
  ('SALES-DOM', 'Sales Domestic', 'ขายในประเทศ', 'team', NULL),
  ('SALES-INTL', 'Sales International', 'ขายต่างประเทศ', 'team', NULL),
  ('SALES-OPS', 'Sales Operation', 'ปฏิบัติการขาย', 'team', NULL),
  ('RND', 'Research & Development', 'วิจัยและพัฒนา', 'department', NULL),
  ('PS', 'Professional Service', 'บริการเชิงวิชาชีพ', 'department', NULL),
  ('RND-AIOPS', 'AIOps, ESG & GRC', 'เอไอออปส์ อีเอสจี แอนด์ จีอาร์ซี', 'team', NULL),
  ('RND-ITSM', 'ITSM & Data Privacy', 'ไอทีเอสเอ็ม แอนด์ ดาต้าไพรวาซี', 'team', NULL),
  ('RND-SQA', 'Software Quality', 'คุณภาพซอฟต์แวร์', 'team', NULL),
  ('RND-UXUI', 'UX/UI', 'ยูเอ็กซ์/ยูไอ', 'team', NULL),
  ('PS-SUPPORT', 'Support', 'ซัพพอร์ต', 'team', NULL),
  ('ACCOUNTING', 'Accounting', 'บัญชี', 'department', NULL),
  ('FIN-BUDGET', 'Finance & Budgeting', 'การเงินและงบประมาณ', 'department', NULL),
  ('GOV', 'Governance', 'การกำกับดูแล', 'department', NULL),
  ('SUSTAIN', 'Sustainability', 'ความยั่งยืน', 'department', NULL),
  ('GOV-COMPLIANCE', 'Compliance', 'การปฏิบัติตามกฎระเบียบ', 'team', NULL),
  ('GOV-LEGAL', 'Legal', 'กฎหมาย', 'team', NULL),
  ('SUSTAIN-HR', 'Human Resource Management', 'บริหารทรัพยากรบุคคล', 'team', NULL),
  ('SUSTAIN-TALENT', 'Talent Acquisition', 'สรรหาบุคลากร', 'team', NULL),
  ('SUSTAIN-LEARNDEV', 'Learning Development', 'พัฒนาการเรียนรู้', 'team', NULL),
  ('SUSTAIN-PROCESS', 'Process Improvement', 'ปรับปรุงกระบวนการ', 'team', NULL),
  ('SUSTAIN-CORPSVC', 'Corporate Service', 'บริการองค์กร', 'team', NULL);

-- ผูก parent ทีละกลุ่ม (ทำหลัง insert เพราะอ้าง org_unit_id ของแถวอื่นในตารางเดียวกัน)
UPDATE org_unit SET parent_org_unit_id = (SELECT org_unit_id FROM org_unit WHERE code = 'BOD')
  WHERE code IN ('AUDIT-RISK-COMM', 'EXEC-COMM', 'NOM-REM-GOV-COMM', 'COMPANY-SEC', 'CEO');

UPDATE org_unit SET parent_org_unit_id = (SELECT org_unit_id FROM org_unit WHERE code = 'AUDIT-RISK-COMM')
  WHERE code IN ('INT-AUDIT', 'RISK-WG');

UPDATE org_unit SET parent_org_unit_id = (SELECT org_unit_id FROM org_unit WHERE code = 'CEO')
  WHERE code IN ('STRATEGY-RISK', 'DPO', 'IT-SUPPORT', 'CCO', 'CTO', 'CFO', 'CGO');

UPDATE org_unit SET parent_org_unit_id = (SELECT org_unit_id FROM org_unit WHERE code = 'CCO')
  WHERE code IN ('MKT', 'SOL', 'SALES-BD', 'PROJ-DELIVERY');

UPDATE org_unit SET parent_org_unit_id = (SELECT org_unit_id FROM org_unit WHERE code = 'MKT')
  WHERE code IN ('MKT-PRODUCT', 'MKT-BRANDING', 'MKT-ACQUISITION', 'MKT-CREATIVE');

UPDATE org_unit SET parent_org_unit_id = (SELECT org_unit_id FROM org_unit WHERE code = 'SOL')
  WHERE code IN ('SOL-OPSTECH', 'SOL-REGTECH', 'SOL-BA');

UPDATE org_unit SET parent_org_unit_id = (SELECT org_unit_id FROM org_unit WHERE code = 'SALES-BD')
  WHERE code IN ('SALES-DOM', 'SALES-INTL', 'SALES-OPS');

UPDATE org_unit SET parent_org_unit_id = (SELECT org_unit_id FROM org_unit WHERE code = 'CTO')
  WHERE code IN ('RND', 'PS');

UPDATE org_unit SET parent_org_unit_id = (SELECT org_unit_id FROM org_unit WHERE code = 'RND')
  WHERE code IN ('RND-AIOPS', 'RND-ITSM', 'RND-SQA', 'RND-UXUI');

UPDATE org_unit SET parent_org_unit_id = (SELECT org_unit_id FROM org_unit WHERE code = 'PS')
  WHERE code IN ('PS-SUPPORT');

UPDATE org_unit SET parent_org_unit_id = (SELECT org_unit_id FROM org_unit WHERE code = 'CFO')
  WHERE code IN ('ACCOUNTING', 'FIN-BUDGET');

UPDATE org_unit SET parent_org_unit_id = (SELECT org_unit_id FROM org_unit WHERE code = 'CGO')
  WHERE code IN ('GOV', 'SUSTAIN');

UPDATE org_unit SET parent_org_unit_id = (SELECT org_unit_id FROM org_unit WHERE code = 'GOV')
  WHERE code IN ('GOV-COMPLIANCE', 'GOV-LEGAL');

UPDATE org_unit SET parent_org_unit_id = (SELECT org_unit_id FROM org_unit WHERE code = 'SUSTAIN')
  WHERE code IN ('SUSTAIN-HR', 'SUSTAIN-TALENT', 'SUSTAIN-LEARNDEV', 'SUSTAIN-PROCESS', 'SUSTAIN-CORPSVC');
```

**Query ตรวจสอบ** (ควร return 0 แถว ถ้า seed ครบ — ทุกหน่วยงานยกเว้น BOD ต้องมี parent):

```sql
SELECT code, name_en FROM org_unit WHERE parent_org_unit_id IS NULL AND code <> 'BOD';
```

---

## 4. Seed data — product (จากโฟลเดอร์จริงใน `D:\LMS\lesson`)

รายชื่อโฟลเดอร์ที่พบจริงใน `D:\LMS\lesson` (18 ผลิตภัณฑ์) — insert เป็น `product` โดย **ไม่เดา `owner_org_unit_id`**
ยกเว้น NDPP ที่มีการเดาไว้แล้วใน `NDPP_DB_และโครงสร้างองค์กรจริง.md` (และเอกสารนั้นเองก็ระบุชัดว่ายังไม่ยืนยันกับ HR/CTO จริง)
ผลิตภัณฑ์อื่นที่เหลือทั้งหมดควรให้ทีมผลิตภัณฑ์/HR ยืนยัน owner ก่อนใช้งานจริง:

```sql
INSERT INTO product (code, name, owner_org_unit_id, status) VALUES
  ('NDPP', 'Netka Data Privacy & Protection', (SELECT org_unit_id FROM org_unit WHERE code = 'RND-ITSM'), 'active'),
  ('AViewPlus', 'AViewPlus', NULL, 'active'),
  ('Entrust', 'Entrust', NULL, 'active'),
  ('EnXus', 'EnXus', NULL, 'active'),
  ('N-AIOps', 'Netka AIOps', NULL, 'active'),
  ('NetkaEnTelligence', 'Netka EnTelligence', NULL, 'active'),
  ('NGDA', 'NGDA', NULL, 'active'),
  ('NLG', 'NLG', NULL, 'active'),
  ('NLG-MDES', 'NLG-MDES', NULL, 'active'),
  ('NLG-NTA', 'NLG-NTA', NULL, 'active'),
  ('NLG-NTS4003.1', 'NLG-NTS4003.1', NULL, 'active'),
  ('NNM', 'NNM', NULL, 'active'),
  ('NNMX', 'NNMX', NULL, 'active'),
  ('NSD', 'NSD', NULL, 'active'),
  ('NSDX', 'NSDX', NULL, 'active'),
  ('NSDX-Automation', 'NSDX + Automation', NULL, 'active'),
  ('SMS', 'SMS', NULL, 'active'),
  ('SOAR', 'SOAR', NULL, 'active');
```

> **หมายเหตุ:** `NDPP` เป็นผลิตภัณฑ์เดียวที่ตรวจแล้วว่ามีเนื้อหาหลักสูตรออกแบบไว้ครบ (ดูหัวข้อ 6) ผลิตภัณฑ์ที่เหลือมีแต่ไฟล์ manual/release
> note ในโฟลเดอร์ (`01_Manuals`, release folders เช่น R1.0.0 ฯลฯ) ยังไม่ได้แปลงเป็นโครงสร้างวิชา — เป็นงานต่อยอดที่ต้องทำทีละ
> ผลิตภัณฑ์ ไม่ได้อยู่ในขอบเขตของเอกสารนี้

---

## 5. การอยู่ร่วมกับสคีมาเดิม (`lms_reporting` ที่รันอยู่จริง)

Schema เดิม (เอกสารเต็มดู `netka-lms-db-schema-for-chatgpt.md`) ยังใช้งานได้ปกติ ไม่ต้องรื้อ — ตารางใหม่ในเอกสารนี้ต่อกับของเดิม
ผ่าน **string key เท่านั้น ไม่มี FK ข้าม concern** (แนวทางเดียวกับที่ของเดิมต่อกับ Moodle):

### 5.1 `course.moodle_course_id` ↔ `course_meta."courseId"`

Migrate วิชาเดิมทั้ง 16 รายการเข้า `course` โดยไม่ต้องพิมพ์มือ:

```sql
INSERT INTO course (code, title, level, moodle_course_id, pass_score, status)
SELECT
  'LEGACY-' || cm."courseId",
  COALESCE(cm."titleTh", 'Course ' || cm."courseId"),
  cm.level,
  cm."courseId",
  cm."passScore",
  cm.status::text
FROM course_meta cm
WHERE NOT EXISTS (SELECT 1 FROM course c WHERE c.moodle_course_id = cm."courseId");
```

### 5.2 `department_enum_org_unit_map` ↔ `user_department.department`

```sql
INSERT INTO department_enum_org_unit_map (department, org_unit_id, needs_confirmation, note) VALUES
  ('Sales',        (SELECT org_unit_id FROM org_unit WHERE code = 'SALES-BD'),   false, NULL),
  ('Presales',     (SELECT org_unit_id FROM org_unit WHERE code = 'SOL'),        true,  'เดาว่า presales อยู่ในทีม Solution ตามเหตุผลใน NDPP_DB doc ข้อ 3 (ทีม Solution ทำ pre-sales/scoping) — ยังไม่ยืนยัน'),
  ('Engineer',     (SELECT org_unit_id FROM org_unit WHERE code = 'PS-SUPPORT'), true,  'เดาว่า Engineer = field engineer สังกัด Professional Service/Support — ยังไม่ยืนยันกับ HR'),
  ('Support',      (SELECT org_unit_id FROM org_unit WHERE code = 'IT-SUPPORT'), false, NULL),
  ('Dev',          (SELECT org_unit_id FROM org_unit WHERE code = 'RND'),        true,  'Dev เดิมเป็นค่า generic — เดาว่าใกล้เคียง R&D ที่สุด'),
  ('Management',   (SELECT org_unit_id FROM org_unit WHERE code = 'CEO'),        true,  'Management เป็น generic cross-department supervisor ไม่ตรงหน่วยงานใดในผังโดยตรง — ผูกกับ CEO office ชั่วคราว'),
  ('Executive',    (SELECT org_unit_id FROM org_unit WHERE code = 'CEO'),        true,  'Executive เป็น generic ผู้บริหารระดับสูง ไม่ตรง node ใดตรงๆ'),
  ('Marketing',    (SELECT org_unit_id FROM org_unit WHERE code = 'MKT'),        false, NULL),
  ('Solution',     (SELECT org_unit_id FROM org_unit WHERE code = 'SOL'),        false, NULL),
  ('ProjectDelivery', (SELECT org_unit_id FROM org_unit WHERE code = 'PROJ-DELIVERY'), false, NULL),
  ('RnD',          (SELECT org_unit_id FROM org_unit WHERE code = 'RND'),        false, NULL),
  ('ProfessionalService', (SELECT org_unit_id FROM org_unit WHERE code = 'PS'),  false, NULL),
  ('Finance',       (SELECT org_unit_id FROM org_unit WHERE code = 'FIN-BUDGET'), true, 'Finance enum เดิมรวม Accounting + Finance&Budgeting ไว้ค่าเดียว — ผูกกับ FIN-BUDGET เป็นหลัก แนะนำแยกตอน migrate จริง'),
  ('Compliance',    (SELECT org_unit_id FROM org_unit WHERE code = 'GOV-COMPLIANCE'), false, NULL),
  ('HR',            (SELECT org_unit_id FROM org_unit WHERE code = 'SUSTAIN-HR'), true, 'HR enum เดิมรวมทุก sub-team ใต้ Sustainability ไว้ค่าเดียว — ผูกกับ SUSTAIN-HR เป็นหลัก แนะนำแยกตอน migrate จริง'),
  ('DPO',           (SELECT org_unit_id FROM org_unit WHERE code = 'DPO'),        false, NULL),
  ('StrategyRisk',  (SELECT org_unit_id FROM org_unit WHERE code = 'STRATEGY-RISK'), false, NULL),
  ('ITSupport',     (SELECT org_unit_id FROM org_unit WHERE code = 'IT-SUPPORT'), false, NULL);
```

7 แถวมี `needs_confirmation = true` — ควรเอาไปให้ HR/หัวหน้าสายงานยืนยันก่อนใช้ตัดสินใจอะไรที่กระทบคน (เช่น auto-assign บังคับเรียน)

---

## 6. ตัวอย่างใช้งานจริง — NDPP (ต่อยอดจาก `NDPP_DB_และโครงสร้างองค์กรจริง.md`)

เอกสารนั้นเขียน SQL ตัวอย่างไว้แล้วโดยอ้าง schema นี้ล่วงหน้า — รันได้ตรงๆ กับตารางข้างบน:

```sql
-- 3 วิชา NDPP (นอกเหนือจาก legacy courseId 26-40 ที่ migrate มาจาก course_meta ในหัวข้อ 5.1)
INSERT INTO course (code, title, level, product_id, pass_score) VALUES
  ('NDPP101', 'NDPP Awareness: PDPA & Product Overview', '101',
    (SELECT product_id FROM product WHERE code = 'NDPP'), 70),
  ('NDPP201', 'NDPP Practitioner: NDPM Methodology & Installation', '201',
    (SELECT product_id FROM product WHERE code = 'NDPP'), 70),
  ('NDPP301', 'NDPP Specialist: API Integration & Certification', '301',
    (SELECT product_id FROM product WHERE code = 'NDPP'), 80);

UPDATE course SET prerequisite_course_id = (SELECT course_id FROM course WHERE code = 'NDPP101')
  WHERE code = 'NDPP201';
UPDATE course SET prerequisite_course_id = (SELECT course_id FROM course WHERE code = 'NDPP201')
  WHERE code = 'NDPP301';

-- ทุก division ต้องเรียน NDPP101 (mandatory)
INSERT INTO org_unit_course_requirement (org_unit_id, course_id, requirement_type, deadline_days)
SELECT org_unit_id, (SELECT course_id FROM course WHERE code = 'NDPP101'), 'mandatory', 60
FROM org_unit WHERE unit_type = 'division';

-- ทีมเจ้าของสินค้า + Support ต้อง NDPP201 (mandatory), Solution แนะนำ, Governance แนะนำ NDPP101 เพิ่ม
INSERT INTO org_unit_course_requirement (org_unit_id, course_id, requirement_type, deadline_days) VALUES
  ((SELECT org_unit_id FROM org_unit WHERE code = 'RND-ITSM'),   (SELECT course_id FROM course WHERE code = 'NDPP201'), 'mandatory', 60),
  ((SELECT org_unit_id FROM org_unit WHERE code = 'PS-SUPPORT'), (SELECT course_id FROM course WHERE code = 'NDPP201'), 'mandatory', 60),
  ((SELECT org_unit_id FROM org_unit WHERE code = 'SOL'),        (SELECT course_id FROM course WHERE code = 'NDPP201'), 'recommended', 90),
  ((SELECT org_unit_id FROM org_unit WHERE code = 'GOV'),        (SELECT course_id FROM course WHERE code = 'NDPP101'), 'recommended', 90);

-- Case study จริงจากไฟล์ที่มีอยู่แล้ว (เนื้อหา root_cause/resolution/lesson_learned ยังเป็น placeholder
-- รอเปิดอ่านไฟล์ PDF จริงตามที่ NDPP_DB doc ระบุไว้ — ยังไม่ควรใช้สอนจนกว่าจะกรอกครบ)
INSERT INTO case_study (product_id, related_course_id, title, incident_summary, source_org_unit_id, confidentiality, file_path) VALUES
  ((SELECT product_id FROM product WHERE code = 'NDPP'),
   (SELECT course_id FROM course WHERE code = 'NDPP201'),
   'NDPP SaaS ขึ้น Error 504 Timeout Gateway',
   'ระบบ NDPP บน SaaS แสดง Error 504 Timeout Gateway — รอเปิดอ่านไฟล์ต้นฉบับเพื่อสรุป root cause จริง',
   (SELECT org_unit_id FROM org_unit WHERE code = 'PS-SUPPORT'),
   'internal',
   'D:\LMS\lesson\NDPP\01_Manuals\วิธีแก้ไข NDPP SaaS ขึ้น Error 504 Timeout Gateway.pdf');
```

**Query ตัวอย่างที่มีประโยชน์ที่สุด** — "org_unit X (รวมลูกทุกระดับ) ต้องเรียนวิชาอะไรบ้าง":

```sql
WITH RECURSIVE descendants AS (
  SELECT org_unit_id FROM org_unit WHERE code = 'CCO'        -- เปลี่ยน code ตามที่ต้องการ query
  UNION ALL
  SELECT ou.org_unit_id FROM org_unit ou
  JOIN descendants d ON ou.parent_org_unit_id = d.org_unit_id
)
SELECT DISTINCT c.code, c.title, r.requirement_type, r.deadline_days
FROM org_unit_course_requirement r
JOIN course c ON c.course_id = r.course_id
WHERE r.org_unit_id IN (SELECT org_unit_id FROM descendants)
  AND (r.effective_to IS NULL OR r.effective_to >= CURRENT_DATE);
```

Query นี้คือสิ่งที่ enum แบนเดิมทำไม่ได้ตรงๆ — "ทุกคนใต้ CCO" ต้อง JOIN ผ่านลำดับชั้นจริงของ `org_unit`

---

## 7. Checklist ก่อนใช้งานจริง

- [ ] เอา 7 แถว `needs_confirmation = true` ในหัวข้อ 5.2 ไปให้ HR/หัวหน้าสายงานยืนยัน
- [ ] เอา `owner_org_unit_id` ของ 17 ผลิตภัณฑ์ที่เหลือ (หัวข้อ 4) ไปให้ทีมผลิตภัณฑ์ยืนยัน (ตอนนี้ NULL ทั้งหมดยกเว้น NDPP)
- [ ] รัน migration query หัวข้อ 5.1 กับ `lms_reporting` จริง แล้วตรวจว่าวิชาทั้ง 16 รายการ (courseId 26-42) เข้ามาครบ
- [ ] เปิดอ่านไฟล์ PDF case study จริง (หัวข้อ 6) แล้วกรอก `root_cause`/`resolution`/`lesson_learned` ให้ครบก่อนใช้สอน
- [ ] ตัดสินใจว่าจะ refactor `backend/src/department/departments.ts` ให้ query จาก `org_unit`/`user_org_unit` โดยตรง
      แทน enum แบน เมื่อไหร่ (ไม่บังคับต้องทำทันที — schema นี้ออกแบบให้อยู่คู่ขนานได้ระหว่างเปลี่ยนผ่าน)
- [ ] เพิ่ม unique/exclusion constraint กัน `org_unit_course_requirement` ซ้อนทับช่วงเวลา (effective_from/effective_to)
      ถ้าจะเปิดให้แก้ requirement ผ่าน admin UI จริง (ตอนนี้ UNIQUE คุมแค่ไม่ให้ซ้ำวันเดียวกัน)
