# Prompt: Netka LMS — Department & Course schema

> คัดลอกทั้งไฟล์นี้ (ตั้งแต่ "## Context" ลงไป) วางเป็นข้อความแรกใน ChatGPT ได้เลย เนื้อหาด้านล่างคือ DDL จริงที่ดึงมา
> จาก Postgres ที่รันอยู่จริง (`lms_reporting`, Postgres 16) ไม่ใช่ของสมมติ — ใช้เป็นฐานให้ ChatGPT ต่อยอด/ปรับ/สร้างใหม่
> ในเครื่องอื่นได้ทันทีโดยไม่ต้องเข้าถึง docker หรือ repo ตัวจริง

## Context

บริษัท Netka System ต้องการโครงสร้างฐานข้อมูลสำหรับระบบ LMS (Learning Management System) ที่:

1. **สร้างรายวิชา (course) ได้** และจัดวิชาให้เหมาะกับพนักงานแต่ละแผนกตามผังองค์กรจริง (Board → CEO → CCO/CTO/CFO/CGO
   → 18 หน่วยงานย่อย)
2. **แยกวิชาที่ Netka ผลิตเอง (internal)** ออกจาก **วิชาที่เอามาจากภายนอก (external)** เช่น Docker, Database,
   Elasticsearch, PDPA, GDPR, Network พื้นฐาน, VS Code, DevOps, บัญชี, การเงิน, การตลาด, หลักการขาย, การเจรจาต่อรอง,
   การจบโปรเจค, PM, PMO — วิชา external ต้องเก็บได้ว่ามาจากที่ไหน (`provider`) และลิงก์จริง (`externalUrl`)
3. Engine หลักของระบบคือ **Moodle** (คอร์ส/enrollment/quiz อยู่ใน Moodle) — ตารางด้านล่างเป็นชั้น "metadata" เสริมใน
   Postgres แยกต่างหาก ผูกกับ Moodle ผ่าน `courseId` เป็น string key ธรรมดา **ไม่มี FK constraint ข้าม DB** (Moodle
   เป็น MariaDB คนละเครื่อง เชื่อมได้แค่ระดับ id)

โครงสร้างด้านล่างคือสิ่งที่ implement จริงแล้วและรันอยู่ในระบบตอนนี้ — ทุก enum, ทุกคอลัมน์ ตรวจสอบด้วย
`pg_dump --schema-only` และ `pg_enum` กับ container จริง (2026-07-23)

## Real schema (Postgres 16, ready to run as-is)

```sql
-- ============================================================
-- ENUM TYPES
-- ============================================================

-- Department — 18 ค่า ตรงผังองค์กร Netka 2025 (V3.0.0)
-- 7 ค่าแรก = มีพนักงานตั้งค่าจริงอยู่แล้ว; 11 ค่าหลัง = เพิ่งเปิดตามผังองค์กร ยังไม่มีคนตั้งค่า
CREATE TYPE department_enum AS ENUM (
  'Sales', 'Presales', 'Engineer', 'Support', 'Dev', 'Management', 'Executive',  -- เดิม
  'Marketing', 'Solution', 'ProjectDelivery',                                    -- สาย CCO
  'RnD', 'ProfessionalService',                                                  -- สาย CTO
  'Finance',                                                                     -- สาย CFO
  'Compliance', 'HR',                                                            -- สาย CGO
  'DPO', 'StrategyRisk', 'ITSupport'                                             -- ขึ้นตรง CEO
);

CREATE TYPE course_level_enum AS ENUM ('101', '201', '301', '401', '501');
CREATE TYPE course_status_enum AS ENUM ('draft', 'review', 'ready', 'published', 'needs_revision');
CREATE TYPE course_category_enum AS ENUM ('Product', 'Technical', 'Sales', 'Support', 'Management');
CREATE TYPE course_duration_unit_enum AS ENUM ('hours', 'days');
CREATE TYPE course_review_status_enum AS ENUM ('pending', 'passed', 'needs_minor_fix', 'needs_fix', 'rejected');
CREATE TYPE course_visibility_enum AS ENUM ('public', 'department');
-- internal = Netka ผลิตเอง, external = เนื้อหาจากภายนอก (Docker/PDPA/บัญชี/ฯลฯ)
CREATE TYPE course_origin_enum AS ENUM ('internal', 'external');

CREATE TYPE source_doc_category_enum AS ENUM (
  'Manual', 'InstallationGuide', 'ReleaseNote', 'Slide', 'Datasheet', 'Troubleshooting',
  'Certification', 'Exam', 'UAT', 'LegalReference', 'API', 'Methodology', 'SaaS', 'Prerequisite', 'Other'
);
CREATE TYPE source_doc_language_enum AS ENUM ('TH', 'EN', 'TH+EN');
CREATE TYPE source_doc_status_enum AS ENUM ('cataloged', 'uploaded', 'archived');
CREATE TYPE course_source_link_type_enum AS ENUM ('primary_reference', 'supplementary', 'quiz_source', 'template');
CREATE TYPE product_status_enum AS ENUM ('active', 'deprecated');

-- ============================================================
-- TABLES
-- ============================================================

-- พนักงาน 1 คน = 1 แผนก (ไม่มีตารางพนักงานแยก — userId มาจาก Keycloak/IdP ภายนอก)
CREATE TABLE user_department (
  "userId"     varchar PRIMARY KEY,
  department   department_enum NOT NULL,
  "position"   varchar          -- ตำแหน่งย่อย เช่น "Sales Domestic", "Senior Engineer" (free text ไม่ผูก enum)
);

-- ผลิตภัณฑ์ของ Netka (NDPP, NLG, NSDX, ...) — ต้นทางของ source_documents
CREATE TABLE products (
  "productId"    varchar PRIMARY KEY,
  name           varchar NOT NULL,
  description    varchar,
  status         product_status_enum NOT NULL DEFAULT 'active',
  "createdAt"    timestamp NOT NULL DEFAULT now()
);

-- ตารางหลัก: metadata ของรายวิชา (courseId ผูกกับ Moodle course id)
CREATE TABLE course_meta (
  "courseId"              varchar PRIMARY KEY,
  hours                   integer NOT NULL DEFAULT 0,
  tag                     varchar NOT NULL DEFAULT '',              -- รหัสผลิตภัณฑ์ Netka เอง เช่น NDPP/NLG/NSDX
  "passScore"             integer NOT NULL DEFAULT 70,
  "prerequisiteCourseId"  varchar,
  level                   course_level_enum NOT NULL DEFAULT '101',
  "titleTh"               varchar,
  status                  course_status_enum NOT NULL DEFAULT 'published',
  category                course_category_enum,
  "targetAudience"        text,                                     -- comma-list ของค่า department_enum
  "durationUnit"          course_duration_unit_enum NOT NULL DEFAULT 'hours',
  formats                 text,                                     -- comma-list: Video/Document/Workshop/Quiz/Project
  "ownerUserId"           varchar,
  "reviewerUserId"        varchar,
  version                 varchar NOT NULL DEFAULT 'v1.0',
  "skillTags"             text,
  "createdAt"             timestamp NOT NULL DEFAULT now(),
  "updatedAt"             timestamp NOT NULL DEFAULT now(),
  "reviewChecklist"       text,                                     -- JSON string
  "reviewComment"         text,
  "reviewStatus"          course_review_status_enum NOT NULL DEFAULT 'pending',
  "reviewedBy"            varchar,
  "reviewedAt"            timestamp,
  visibility              course_visibility_enum NOT NULL DEFAULT 'public',
  "visibleDepartments"    text,                                     -- comma-list, ใช้เมื่อ visibility='department'
  -- ---- internal / external course model ----
  origin                  course_origin_enum NOT NULL DEFAULT 'internal',
  provider                varchar,                                  -- "Netka Academy" / "Coursera" / "Udemy" / ...
  "externalUrl"           varchar,                                  -- ตั้งเมื่อ origin='external'
  topics                  text                                      -- comma-list, free-form: Docker,PDPA,Accounting,PMO,...
);

-- บังคับเรียน แบบ 1 แถว = 1 คู่ (department, courseId) — seed คงที่ ไม่มี admin UI
CREATE TABLE mandatory_course_rule (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department   department_enum NOT NULL,
  "courseId"   varchar NOT NULL
);

-- บังคับเรียน แบบ authoring ผ่าน admin UI (rule เดียวครอบหลายแผนก/หลายวิชา + เงื่อนไข)
CREATE TABLE mandatory_learning_rules (
  "ruleId"                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                              varchar NOT NULL,
  departments                       text,             -- null/ว่าง = ทุกแผนก
  positions                         text,
  "learningPaths"                   text,
  "employeeTypes"                   text,
  "courseIds"                       text NOT NULL,
  "deadlineDays"                    integer NOT NULL DEFAULT 30,
  "minPassScore"                    integer NOT NULL DEFAULT 70,
  "requireSequential"               boolean NOT NULL DEFAULT true,
  "requireQuizBeforeFinish"         boolean NOT NULL DEFAULT true,
  "requireBeforeSystemAccess"       boolean NOT NULL DEFAULT false,
  "recertifyMonths"                 integer,
  "notifyChannels"                  text,
  "reminderDaysBefore"              text,
  "notifyManagerOnOverdue"          boolean NOT NULL DEFAULT false,
  "policyRetakeTest"                boolean NOT NULL DEFAULT false,
  "policyAutoAssignSupplementary"   boolean NOT NULL DEFAULT false,
  "policyNotifyManagerForCoaching"  boolean NOT NULL DEFAULT false,
  "policySuspendAdvancedAccess"     boolean NOT NULL DEFAULT false,
  "isDraft"                         boolean NOT NULL DEFAULT true,
  "createdAt"                       timestamp NOT NULL DEFAULT now()
);

-- "แผนก X ต้องเรียนผลิตภัณฑ์ Y ไหม" — ต้นทางของการตัดสินใจก่อนจะมี mandatory_learning_rules จริง
CREATE TABLE product_training_requirements (
  "requirementId"  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "productId"       varchar NOT NULL,
  department        department_enum,          -- null = บังคับทั้งบริษัท
  "position"        varchar,
  "isMandatory"     boolean NOT NULL DEFAULT true,
  reason            text,
  "addedBy"         varchar,
  "createdAt"       timestamp NOT NULL DEFAULT now()
);

-- คลังไฟล์ต้นทาง (manual/slide/exam/...) ก่อนถูกแปลงเป็นบทเรียนจริง
CREATE TABLE source_documents (
  "sourceDocumentId"                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "productId"                       varchar NOT NULL,
  category                          source_doc_category_enum NOT NULL,
  title                             varchar NOT NULL,
  "fileName"                        varchar NOT NULL,
  version                           varchar,
  language                          source_doc_language_enum NOT NULL DEFAULT 'EN',
  "fileType"                        varchar,
  "fileSizeBytes"                   integer,
  "sourcePath"                      varchar,          -- path บนเครื่อง ก่อนอัปโหลดเข้า object storage จริง
  "storageKey"                      varchar,          -- key ใน object storage เมื่ออัปโหลดแล้ว
  status                            source_doc_status_enum NOT NULL DEFAULT 'cataloged',
  "isLatestVersion"                 boolean NOT NULL DEFAULT true,
  "supersededBySourceDocumentId"    varchar,
  "containsSensitiveData"           boolean NOT NULL DEFAULT false,
  "sensitiveDataNote"               text,
  "addedBy"                         varchar,
  "createdAt"                       timestamp NOT NULL DEFAULT now()
);

-- ไฟล์ต้นทางไหน ถูกใช้สร้างวิชา/บท/เนื้อหาไหนจริง (traceability)
CREATE TABLE course_source_links (
  "linkId"            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "sourceDocumentId"  varchar NOT NULL,
  "courseId"          varchar NOT NULL,
  "chapterId"         varchar,
  "lessonId"          varchar,
  "contentFileId"     varchar,
  "linkType"          course_source_link_type_enum NOT NULL DEFAULT 'primary_reference',
  notes               text,
  "createdAt"         timestamp NOT NULL DEFAULT now()
);

-- ============================================================
-- EXAMPLE SEED — ตัวอย่างจริงที่ insert ไปแล้วในระบบ Netka
-- ============================================================

INSERT INTO mandatory_course_rule (department, "courseId") VALUES
  ('Engineer', '26'), ('Engineer', '27'), ('Engineer', '28');

-- ตัวอย่างวิชา external ตามหัวข้อที่ขอ (Docker/PDPA/บัญชี/PM ฯลฯ) — โครงตัวอย่าง ยังไม่ได้ใส่จริงในระบบ Netka
INSERT INTO course_meta ("courseId", tag, "titleTh", origin, provider, "externalUrl", topics, "targetAudience", category) VALUES
  ('ext-docker-101', 'EXT', 'Docker เบื้องต้นสำหรับวิศวกร', 'external', 'Udemy',
   'https://example.com/docker-101', 'Docker,DevOps', 'Engineer,RnD', 'Technical'),
  ('ext-pmpmo-101', 'EXT', 'การบริหารโปรเจคและ PMO เบื้องต้น', 'external', 'LinkedIn Learning',
   'https://example.com/pm-pmo', 'ProjectManagement,PMO', 'ProjectDelivery,Management', 'Management'),
  ('ext-accounting-101', 'EXT', 'บัญชีเบื้องต้นสำหรับผู้ไม่ใช่นักบัญชี', 'external', 'Coursera',
   'https://example.com/accounting-101', 'Accounting,Finance', 'Finance', 'Management');
```

## สิ่งที่อยากให้ ChatGPT ช่วยต่อ (ปรับตามที่ต้องการจริง)

- ออกแบบ FK/constraint เพิ่มเติมถ้าจะย้ายไปทำจริงในโปรเจกต์ใหม่ที่ไม่ได้บังคับ "no FK ข้าม courseId" แบบระบบเดิม
- Query ตัวอย่าง: "หาวิชาทั้งหมดที่ department X ต้องเรียน (รวมทั้ง targetAudience, visibleDepartments,
  mandatory_course_rule, mandatory_learning_rules ทั้ง 4 แหล่ง)"
- ออกแบบ index ที่เหมาะสม (เช่น GIN index บน `topics`/`targetAudience` ถ้าจะ filter บ่อย — ตอนนี้เก็บเป็น comma-text
  ไม่ใช่ array จริง เพราะ TypeORM `simple-array` เก็บแบบนั้น)
- เพิ่มวิชา external จริงตามหัวข้อที่ Netka ต้องการ (Docker, Database, Elasticsearch, PDPA, GDPR, Network, VS Code,
  DevOps, บัญชี, การเงิน, การตลาด, หลักการขาย, การเจรจาต่อรอง, การจบโปรเจค, PM, PMO)
