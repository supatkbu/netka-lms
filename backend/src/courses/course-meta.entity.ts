import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from "typeorm";

// Current behavior: new rows fail closed as drafts. The production migration
// changes only the database default and preserves every existing row.
// Historical context from when this status column was first introduced:
// Authoring workflow status (Section 1/8 of the admin course-authoring
// plan). Defaults to "published" — every course created before this field
// existed (and every course created the current single-shot way, where
// clicking "เผยแพร่รายวิชา" both creates the Moodle course AND makes it live)
// really is already published, so defaulting to "draft" would have
// silently hidden 19 real, working courses from the catalog the moment
// this column was added.
export type CourseStatus = "draft" | "review" | "ready" | "published" | "needs_revision";
export type CourseCategory = "Product" | "Technical" | "Sales" | "Support" | "Management";
export type LearningFormat = "Video" | "Document" | "Workshop" | "Quiz" | "Project";
export type CourseVisibility = "public" | "department";

// Netka Academy's own course taxonomy (level/hours/tag/passScore) — Moodle's
// course object has no native equivalent. This is a lightweight stand-in for
// the COMPETENCY_FRAMEWORK table from the ER diagram (not built yet, see
// CLAUDE.md); courseId is Moodle's own course id, kept as the join key so
// CoursesService can merge this onto the Moodle course list/detail response.
@Entity("course_meta")
export class CourseMeta {
  @PrimaryColumn()
  courseId: string;

  // 5-tier level: 101 Foundation -> 201 Practitioner -> 301 Specialist -> 401
  // Professional -> 501 Expert (Netka System curriculum standard — see
  // course-plan doc).
  @Column({ type: "enum", enum: ["101", "201", "301", "401", "501"], default: "101" })
  level: "101" | "201" | "301" | "401" | "501";

  @Column({ default: 0 })
  hours: number;

  @Column({ default: "" })
  tag: string;

  @Column({ default: 70 })
  passScore: number;

  // Real prerequisite chain (e.g. NDPP01 -> NDPP02), set explicitly by the
  // admin in the course-creation wizard — not inferred from course codes.
  // Enforced server-side in EnrollmentsService.create().
  @Column({ nullable: true })
  prerequisiteCourseId?: string;

  // Moodle's fullname (Course.title) is English-only for the NDPP/NLG/NSDX
  // catalog — this holds the Thai display name shown alongside it on the
  // course detail page and the certificate PDF. Nullable/optional since
  // older courses already have a Thai fullname and don't need a duplicate.
  @Column({ nullable: true })
  titleTh?: string;

  // Real workflow state — CoursesService.list() (the learner-facing
  // catalog) only returns "published" courses; everything else stays
  // invisible to learners until an admin flips it, same as any real LMS
  // authoring pipeline. CoursesService.listAll() (admin-only) returns every
  // status for the dashboard/course list.
  @Column({ type: "enum", enum: ["draft", "review", "ready", "published", "needs_revision"], default: "draft" })
  status: CourseStatus;

  @Column({ type: "enum", enum: ["Product", "Technical", "Sales", "Support", "Management"], nullable: true })
  category?: CourseCategory;

  // Dev/Engineer/Sales/Presales/Support — who this course is meant for,
  // distinct from `tag` (which carries the product code, e.g. NDPP/NLG/NSDX).
  @Column({ type: "simple-array", nullable: true })
  targetAudience?: string[];

  @Column({ type: "enum", enum: ["hours", "days"], default: "hours" })
  durationUnit: "hours" | "days";

  // Video/Document/Workshop/Quiz/Project — how the content is delivered;
  // a course can combine more than one.
  @Column({ type: "simple-array", nullable: true })
  formats?: LearningFormat[];

  // Raw Keycloak user ids (no user directory exists — same limitation
  // already accepted for UserDepartment/Enrollment's userId fields).
  @Column({ nullable: true })
  ownerUserId?: string;

  @Column({ nullable: true })
  reviewerUserId?: string;

  @Column({ default: "v1.0" })
  version: string;

  // Which Competency Framework skills (see competency/competency-skill.entity.ts)
  // this course is tagged with — feeds the Skill Gap Engine's course
  // recommendations. Stores skill NAMES (not ids): simplest join for a
  // taxonomy this small, and skill names are stable/human-meaningful
  // rather than opaque uuids in course-authoring UI state.
  @Column({ type: "simple-array", nullable: true })
  skillTags?: string[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  // Content Review step ("ตรวจสอบเนื้อหา") — real admin self-review, stored
  // per course. Checklist keys match ContentReviewChecklistItem ids on the
  // frontend (CONTENT_REVIEW_CHECKLIST); stored generically as a JSON map
  // here since the item set only needs to be a stable contract with the UI,
  // not a relational structure.
  @Column({ type: "simple-json", nullable: true })
  reviewChecklist?: Record<string, boolean>;

  @Column({ type: "text", nullable: true })
  reviewComment?: string;

  @Column({
    type: "enum",
    enum: ["pending", "passed", "needs_minor_fix", "needs_fix", "rejected"],
    default: "pending",
  })
  reviewStatus: "pending" | "passed" | "needs_minor_fix" | "needs_fix" | "rejected";

  @Column({ nullable: true })
  reviewedBy?: string;

  @Column({ type: "timestamp", nullable: true })
  reviewedAt?: Date;

  // Publish Course step ("เผยแพร่รายวิชา") — catalog visibility. "public" (the
  // default, matches every course's current real behavior) shows the course
  // to every learner; "department" restricts it to visibleDepartments only,
  // reusing the same Department taxonomy already real for mandatory-course
  // targeting (see department/user-department.entity.ts). Position/new-hire/
  // learning-path targeting from the mockup have no such concept anywhere
  // else in this app, so they're not modeled here rather than faked.
  @Column({ type: "enum", enum: ["public", "department"], default: "public" })
  visibility: CourseVisibility;

  @Column({ type: "simple-array", nullable: true })
  visibleDepartments?: string[];

  // Netka's own authored curriculum (NDPP/NLG/NSDX/...) vs. curated
  // third-party material (Docker/Elasticsearch/Accounting/PM.../etc — see
  // the department-course mapping in DEPARTMENT_COURSE_GAP_ANALYSIS.md).
  // "external" courses still get a real Moodle course shell (see
  // CoursesService.create) so enrollment/progress/certificate tracking
  // works unchanged — only `provider`/`externalUrl` and typically a
  // single externalLink-based lesson (see ContentFile.externalLink)
  // distinguish them from an internally-authored course.
  @Column({ type: "enum", enum: ["internal", "external"], default: "internal" })
  origin: "internal" | "external";

  // Who actually produced the content: "Netka Academy" (or left unset) for
  // internal courses; the real vendor/platform name for external ones
  // (e.g. "Coursera", "Udemy", "LinkedIn Learning", or an internal SME's
  // department when the course is a recorded internal talk, not a
  // structured Netka Academy production).
  @Column({ nullable: true })
  provider?: string;

  // Set when origin="external" and the course is (or links out to) content
  // Netka doesn't host — the source URL a learner/admin can open directly.
  @Column({ nullable: true })
  externalUrl?: string;

  // General subject taxonomy (Docker, Database, Elasticsearch, PDPA, GDPR,
  // Networking, VSCode, DevOps, Accounting, Finance, Marketing, Sales,
  // Negotiation, ProjectManagement, PMO, ...) — deliberately free-form
  // rather than another enum, since this list is open-ended and will keep
  // growing as more external/cross-department courses are added. Distinct
  // from `tag`, which is Netka's own product code (NDPP/NLG/NSDX), and
  // from `skillTags`, which drives the Skill Gap Engine's competency
  // matching — this is a plain browse/search facet for the catalog.
  @Column({ type: "simple-array", nullable: true })
  topics?: string[];

  // เส้นทางการเรียนรู้ (Learning Track) ที่รายวิชานี้สังกัด — เช่น
  // "Data Protection Track", "Leadership Track" กลุ่มวิชาที่ควรเรียนต่อเนื่อง
  // กัน. Workflow 8 ("การสร้างหลักสูตร") เพิ่มตาราง programs/learning-track.entity.ts
  // ("สร้าง Program"/"สร้าง Learning Track") ให้แล้ว — คอลัมน์นี้ยังคงเก็บเป็น
  // ชื่อ (string) เหมือนเดิมเพื่อไม่ต้อง migrate ข้อมูลเก่า ไม่ใช่ FK จริง แต่
  // CoursesService.create() validate แล้วว่าต้องตรงกับ LearningTrack.name
  // แถวจริงเสมอ (กันพิมพ์ผิดเงียบๆ) ไม่ใช่ free-text ที่ไม่ตรวจอะไรเลยอีกต่อไป
  @Column({ nullable: true })
  learningTrack?: string;

  // วัตถุประสงค์ของรายวิชา (Course Objectives) — สิ่งที่รายวิชานี้ตั้งใจสอน
  @Column({ type: "text", nullable: true })
  objectives?: string;

  // ผลลัพธ์การเรียนรู้ที่คาดหวัง (Learning Outcome) — สิ่งที่ผู้เรียนทำได้
  // หลังเรียนจบ แยกจาก objectives เพราะเป็นคนละมุม (ตั้งใจสอนอะไร vs
  // ผู้เรียนทำอะไรได้จริง) ตามขั้นตอนการสร้างรายวิชาจริงของ Netka Academy
  @Column({ type: "text", nullable: true })
  learningOutcome?: string;

  // Workflow 27 ("Course Progress") ขั้นตอน "คำนวณตาม Weight ของ Course" —
  // สัดส่วนน้ำหนักของ 4 องค์ประกอบที่ประกอบกันเป็น Overall Progress ถ่วง
  // น้ำหนัก (ProgressService.computeOverallProgress ใน progress module).
  // ค่า default 30/30/30/10 ตรงกับตัวอย่างสัดส่วนน้ำหนักที่ระบุไว้ใน
  // workflow เอง ผลรวมต้องเท่ากับ 100 เสมอ — validate ใน
  // CoursesService.updateProgressWeights ไม่ใช่ DB constraint (รูปแบบ
  // เดียวกับ PracticalService.validateRubric ที่เช็ครวม rubric ใน service).
  //
  // เป็น "ตัวเลขที่โชว์คู่กัน" เท่านั้น — เกณฑ์ผ่านวิชา/การออก certificate
  // จริง (QuizService.submit + PracticalService.review) ยังใช้ตรรกะเดิม
  // (สอบผ่าน + งานปฏิบัติภาคบังคับผ่าน) ไม่ได้ถูกแทนที่ด้วยค่าถ่วงน้ำหนักนี้
  // — ตามที่ยืนยันกับผู้ใช้แล้วว่าไม่ต้องการให้กระทบ flow การออก certificate
  // เดิม.
  @Column({ type: "int", default: 30 })
  progressWeightLesson: number;

  @Column({ type: "int", default: 30 })
  progressWeightAssessment: number;

  @Column({ type: "int", default: 30 })
  progressWeightLab: number;

  @Column({ type: "int", default: 10 })
  progressWeightManager: number;

  // "ต้องได้รับมอบหมายจาก admin เท่านั้น ไม่สามารถลงเรียนเองได้" — real
  // requirement for the PMP program (2026-09-22). false for every existing
  // course (no change to current self-enroll behavior). When true,
  // EnrollmentsService.create() rejects the request unless it's going
  // through CoursesModule.assignCourse's admin-assignment path
  // (bypassLocks=true, type="assigned") — see EnrollmentsService.create()
  // for the actual gate.
  @Column({ default: false })
  adminAssignOnly: boolean;

  // วิชาอบรมที่ไม่มีแบบทดสอบ (เช่น CyberSecurityAwareness — หลักสูตรสร้างความ
  // ตระหนักรู้ของพนักงานทั้งบริษัท, 2026-09-28) — เดิม enrollment จะกลายเป็น
  // "passed" ได้จาก QuizService.submit() หรือ admin กดเองเท่านั้น วิชาที่ไม่มี
  // quiz จึงค้าง "in-progress" ตลอดไป (และถ้าเป็นวิชาบังคับจะขึ้น overdue).
  // เมื่อเปิดค่านี้ ระบบจะ mark enrollment เป็น "passed" ให้เมื่อผู้เรียนกดจบ
  // ทุกบทและเรียนครบทุก Lesson แล้ว (ContentService.isCompletedWithoutAssessment)
  // — เฉพาะวิชาที่ไม่มี Quiz ที่เผยแพร่ และ ไม่ออกใบประกาศนียบัตร (ใบประกาศ
  // ผูกกับผลสอบ). false สำหรับทุกวิชาที่มีอยู่แล้ว ไม่กระทบพฤติกรรมเดิม
  @Column({ default: false })
  autoCompleteOnLessons: boolean;
}
