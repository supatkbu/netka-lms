"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2, ClipboardCheck, FlaskConical, Plus, Settings2, ShieldCheck, Sparkles, UploadCloud,
} from "lucide-react";
import { api, Course, CourseCategory, CourseLevel, LearningFormat, LearningTrack, Program } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { UploadContentStep } from "@/components/admin/UploadContentStep";
import { QuizBuilderStep } from "@/components/admin/QuizBuilderStep";
import { PracticalBuilderStep } from "@/components/admin/PracticalBuilderStep";
import { CompetencyTagStep } from "@/components/admin/CompetencyTagStep";
import { MandatoryRuleStep } from "@/components/admin/MandatoryRuleStep";
import { ContentReviewStep } from "@/components/admin/ContentReviewStep";
import { PublishCourseStep } from "@/components/admin/PublishCourseStep";
import { courseLabel } from "@/lib/course-name";

const LEVELS: { value: CourseLevel; label: string }[] = [
  { value: "101", label: "101 (Foundation)" },
  { value: "201", label: "201 (Practitioner)" },
  { value: "301", label: "301 (Specialist)" },
  { value: "401", label: "401 (Professional)" },
  { value: "501", label: "501 (Expert)" },
];

const CATEGORIES: CourseCategory[] = ["Product", "Technical", "Sales", "Support", "Management"];
const TARGET_AUDIENCES = ["Dev", "Engineer", "Sales", "Presales", "Support"];
const FORMATS: LearningFormat[] = ["Video", "Document", "Workshop", "Quiz", "Project"];

// CompetencyTagStep used to be its own top-level step (between Lab/Assignment
// and Mandatory Rule) despite being a thin, stateless tag-toggle widget with
// no save/submit of its own (PracticalBuilderStep already reuses it
// internally for per-assessment tags) — folded into the Lab/Assignment step
// below instead of inflating the step count for something that isn't a
// complete workflow segment on its own.
const STEPS = [
  { icon: Plus, label: "สร้างรายวิชาใหม่", desc: "รหัส เช่น NDPP103" },
  { icon: UploadCloud, label: "อัปโหลดเนื้อหา", desc: "วิดีโอ/เอกสาร/H5P" },
  { icon: ClipboardCheck, label: "ตั้งแบบทดสอบ", desc: "เกณฑ์ผ่าน 70%" },
  { icon: FlaskConical, label: "Lab/Assignment + แท็กทักษะ", desc: "งานปฏิบัติ + Rubric + Competency" },
  { icon: Settings2, label: "ตั้งกฎบังคับเรียน", desc: "ระบุแผนก" },
  { icon: ShieldCheck, label: "ตรวจสอบเนื้อหา", desc: "Content Review" },
  { icon: CheckCircle2, label: "เผยแพร่รายวิชา", desc: "เปิดใน Catalog" },
];

function toggleInArray<T>(arr: T[], value: T): T[] {
  return arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value];
}

export default function AdminPage() {
  const router = useRouter();
  const [active, setActive] = useState(0);
  const [existingCourses, setExistingCourses] = useState<Course[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [learningTracks, setLearningTracks] = useState<LearningTrack[]>([]);
  // Set the moment the wizard's course actually exists in the backend —
  // see ensureCourseCreated below for why creation now happens as soon as
  // step 0 is confirmed, not deferred to the final "เผยแพร่รายวิชา" step.
  const [createdCourseId, setCreatedCourseId] = useState<string | null>(null);
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [shortname, setShortname] = useState("");
  const [fullname, setFullname] = useState("");
  const [level, setLevel] = useState<CourseLevel>("101");
  const [prerequisiteCourseId, setPrerequisiteCourseId] = useState("");

  // Workflow 10 (การสร้างรายวิชา) — Program/Learning Track/คำอธิบาย/
  // วัตถุประสงค์/Learning Outcome/คะแนนผ่าน ที่ยังไม่มีในฟอร์มเดิม
  const [program, setProgram] = useState("");
  const [learningTrack, setLearningTrack] = useState("");
  const [description, setDescription] = useState("");
  const [objectives, setObjectives] = useState("");
  const [learningOutcome, setLearningOutcome] = useState("");
  const [passScore, setPassScore] = useState(70);

  // Course Metadata (Section 2 of the plan) — who owns this course, who
  // it's for, and how it's delivered. All optional: courses created before
  // this existed have none of it, and that's fine.
  const [category, setCategory] = useState<CourseCategory | "">("");
  const [targetAudience, setTargetAudience] = useState<string[]>([]);
  const [durationHours, setDurationHours] = useState(2);
  const [durationUnit, setDurationUnit] = useState<"hours" | "days">("hours");
  const [formats, setFormats] = useState<LearningFormat[]>([]);
  const [ownerUserId, setOwnerUserId] = useState("");
  const [reviewerUserId, setReviewerUserId] = useState("");
  const [version, setVersion] = useState("v1.0");

  // Real Competency Framework skill names now (see CompetencyTagStep) — no
  // longer a placeholder default, since these have to match an actual seeded
  // skill's name for the table's selection-highlight to recognize them.
  const [skillTags, setSkillTags] = useState<string[]>([]);
  const skillTagSaveQueue = useRef<Promise<void>>(Promise.resolve());
  // Content Review (Section 8 of the plan) — the admin publishing this
  // course IS the reviewer here (no separate L&D Lead role/account exists
  // in this app), so this step is a real self-review checkbox gate rather
  // than a passive "waiting on someone else" message.
  const [contentReviewed, setContentReviewed] = useState(false);

  // Admin-only list (every status, not just "published") — this wizard's
  // own course needs to show up here the moment it's created as a draft,
  // long before it's published into the real learner catalog.
  const loadCourses = () => {
    api.admin.listAllCourses().then(setExistingCourses);
  };
  useEffect(loadCourses, []);
  useEffect(() => {
    api.programs.list().then(setPrograms);
    api.learningTracks.list().then(setLearningTracks);
  }, []);

  // Workflow 30 ("Content Review") — deep link จาก NotificationBell เมื่อคลิก
  // แจ้งเตือน "มีวิชาส่งมาให้ตรวจ"/"ผล Review ออกแล้ว" (?courseId=...&step=review)
  // ใช้ window.location ตรงๆ แทน useSearchParams เพื่อเลี่ยงต้องเพิ่ม
  // Suspense boundary ให้ทั้งหน้านี้ทั้งที่ต้องใช้แค่ค่าตอน mount ครั้งเดียว
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const courseId = params.get("courseId");
    const step = params.get("step");
    if (courseId) setCreatedCourseId(courseId);
    if (step === "content") setActive(1);
    if (step === "review") setActive(5);
  }, []);

  // Creates the course the FIRST time it's needed (advancing past step 0,
  // or jumping straight to "เผยแพร่รายวิชา" via its tab) and reuses the same
  // id afterward — content upload and the quiz builder need a real
  // courseId to attach anything to, and previously that didn't exist until
  // the very last step, so picking "อัปโหลดเนื้อหา" right after step 0
  // found no course to select at all.
  const ensureCourseCreated = async (): Promise<string> => {
    if (createdCourseId) return createdCourseId;
    setCreateError(null);
    const created = await api.admin.createCourse({
      shortname,
      fullname,
      level,
      summary: description || undefined,
      passScore,
      skillTags,
      prerequisiteCourseId: prerequisiteCourseId || undefined,
      category: category || undefined,
      targetAudience: targetAudience.length ? targetAudience : undefined,
      hours: durationHours,
      durationUnit,
      formats: formats.length ? formats : undefined,
      ownerUserId: ownerUserId || undefined,
      reviewerUserId: reviewerUserId || undefined,
      version,
      status: "draft",
      program: program || undefined,
      learningTrack: learningTrack || undefined,
      objectives: objectives || undefined,
      learningOutcome: learningOutcome || undefined,
    });
    const id = String(created.id);
    setCreatedCourseId(id);
    loadCourses();
    return id;
  };

  const handleSkillTagsChange = (tags: string[]) => {
    setSkillTags(tags);
    if (createdCourseId) {
      skillTagSaveQueue.current = skillTagSaveQueue.current
        .catch(() => undefined)
        .then(async () => {
          await api.admin.updateCourseSkillTags(createdCourseId, tags);
        })
        .catch((err: Error) => {
          setCreateError(`บันทึกแท็กทักษะไม่สำเร็จ: ${err.message}`);
        });
    }
  };

  const handleStepSelect = async (step: number) => {
    if (step === 0 || createdCourseId) {
      setActive(step);
      return;
    }
    if (!shortname.trim() || !fullname.trim()) {
      setCreateError("กรุณากรอกรหัสและชื่อรายวิชาก่อนข้ามไปขั้นตอนอื่น");
      return;
    }
    setCreatingCourse(true);
    try {
      await ensureCourseCreated();
      setActive(step);
    } catch (err: any) {
      setCreateError(`สร้างรายวิชาไม่สำเร็จ: ${err.message}`);
    } finally {
      setCreatingCourse(false);
    }
  };

  const handleNext = async () => {
    if (active !== 0 || createdCourseId) {
      setActive((a) => Math.min(a + 1, 6));
      return;
    }
    if (!shortname.trim() || !fullname.trim()) return;
    setCreatingCourse(true);
    try {
      await ensureCourseCreated();
      setActive((a) => Math.min(a + 1, 6));
    } catch (err: any) {
      setCreateError(`สร้างรายวิชาไม่สำเร็จ: ${err.message}`);
    } finally {
      setCreatingCourse(false);
    }
  };

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <h1 className="font-bold text-2xl text-ink mb-1">{createdCourseId ? "จัดการรายวิชา" : "สร้างรายวิชาใหม่"}</h1>
      <p className="text-[13px] text-muted mb-6">{createdCourseId ? "แก้ไขเนื้อหา แบบทดสอบ งานปฏิบัติ และการตั้งค่าของรายวิชาที่เลือก" : "สร้างและเผยแพร่รายวิชาใหม่เข้าสู่ Course Catalog"}</p>

      <div className="flex gap-2 mb-8">
        {STEPS.map((s, i) => (
          <button
            key={i}
            onClick={() => void handleStepSelect(i)}
            className="flex-1 rounded-2xl border p-4 text-center transition-colors"
            style={{ borderColor: active === i ? "rgb(var(--c-amber))" : "rgb(var(--c-line))", background: active === i ? "rgb(var(--c-amberbg))" : "rgb(var(--c-card))" }}
          >
            <s.icon size={19} className="mx-auto mb-2" color={active === i ? "rgb(var(--c-amber))" : "rgb(var(--c-ok))"} />
            <div className="text-[11.5px] font-bold text-ink">{s.label}</div>
            <div className="text-[9.5px] text-muted mt-0.5">{s.desc}</div>
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-6">
        {active === 0 && (
          <div className="flex flex-col gap-3">
            {createdCourseId && (
              <div className="rounded-lg px-3 py-2 bg-tealbg text-teal text-[12px]">
                รายวิชานี้ถูกสร้างแล้ว (Moodle course id {createdCourseId}, สถานะ Draft) — แก้ไขฟิลด์ด้านล่างจะไม่ถูกบันทึกซ้ำ
                ไปแก้ไขสถานะ/ข้อมูลเพิ่มเติมได้ที่หน้า &quot;รายวิชาทั้งหมด&quot;
              </div>
            )}
            {createError && <div className="text-[12px] text-red">{createError}</div>}

            <label className="text-xs font-semibold text-ink">Program</label>
            <div className="flex gap-2 flex-wrap items-center">
              {programs.map((p) => (
                <button key={p.programId} onClick={() => setProgram(p.programId)}>
                  <Pill tone={program === p.programId ? "teal" : "neutral"}>{p.programId}</Pill>
                </button>
              ))}
            </div>
            {programs.length === 0 && (
              <div className="text-[11px] text-muted">
                ยังไม่มี Program ในระบบ — สร้างก่อนได้ที่หน้า{" "}
                <a href="/admin/programs" target="_blank" className="text-ink underline font-semibold">
                  จัดการ Program
                </a>
              </div>
            )}

            <label className="text-xs font-semibold text-ink">รหัสวิชา</label>
            <input
              value={shortname}
              onChange={(e) => setShortname(e.target.value)}
              placeholder="เช่น NDPP103"
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
            />
            <label className="text-xs font-semibold text-ink">ชื่อรายวิชา</label>
            <input
              value={fullname}
              onChange={(e) => setFullname(e.target.value)}
              placeholder="เช่น การบริหารทีมข้ามสายงาน"
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
            />
            <label className="text-xs font-semibold text-ink">ระดับ</label>
            <div className="flex gap-2 flex-wrap">
              {LEVELS.map((l) => (
                <button key={l.value} onClick={() => setLevel(l.value)}>
                  <Pill tone={level === l.value ? "teal" : "neutral"}>{l.label}</Pill>
                </button>
              ))}
            </div>

            <label className="text-xs font-semibold text-ink">Learning Track</label>
            <select
              value={learningTrack}
              onChange={(e) => setLearningTrack(e.target.value)}
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
            >
              <option value="">— ไม่ระบุ —</option>
              {learningTracks.map((t) => (
                <option key={t.trackId} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>
            <div className="text-[11px] text-muted">
              กลุ่มเส้นทางการเรียนรู้ที่รายวิชานี้สังกัด (ยังไม่มีการบังคับลำดับจริง ใช้จัดกลุ่ม/ค้นหาเป็นหลัก) — สร้าง Track ใหม่ได้ที่หน้า{" "}
              <a href="/admin/learning-tracks" target="_blank" className="text-ink underline font-semibold">
                จัดการ Learning Track
              </a>
            </div>

            <label className="text-xs font-semibold text-ink mt-2">รายวิชาก่อนหน้า (ถ้ามี)</label>
            <select
              value={prerequisiteCourseId}
              onChange={(e) => setPrerequisiteCourseId(e.target.value)}
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
            >
              <option value="">— ไม่มี —</option>
              {existingCourses.map((c) => (
                <option key={c.courseId} value={c.courseId}>
                  {courseLabel(c)}
                </option>
              ))}
            </select>
            <div className="text-[11px] text-muted">
              ผู้เรียนต้องผ่านรายวิชานี้ก่อนจึงจะลงทะเบียนรายวิชาใหม่ได้
            </div>

            <label className="text-xs font-semibold text-ink mt-2">คำอธิบายรายวิชา</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="อธิบายภาพรวมของรายวิชานี้"
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
            />

            <label className="text-xs font-semibold text-ink">วัตถุประสงค์ของรายวิชา</label>
            <textarea
              value={objectives}
              onChange={(e) => setObjectives(e.target.value)}
              rows={3}
              placeholder="รายวิชานี้ตั้งใจสอนอะไร"
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
            />

            <label className="text-xs font-semibold text-ink">Learning Outcome</label>
            <textarea
              value={learningOutcome}
              onChange={(e) => setLearningOutcome(e.target.value)}
              rows={3}
              placeholder="ผู้เรียนจะทำอะไรได้หลังเรียนจบ"
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
            />

            {/* Course Metadata (Section 2 of the plan) */}
            <div className="mt-4 pt-4 border-t border-gray-100 flex flex-col gap-3">
              <div className="text-[12.5px] font-bold text-ink">ข้อมูลหลักของรายวิชา</div>

              <label className="text-xs font-semibold text-ink">หมวดหมู่รายวิชา</label>
              <div className="flex gap-2 flex-wrap">
                {CATEGORIES.map((c) => (
                  <button key={c} onClick={() => setCategory(c)}>
                    <Pill tone={category === c ? "teal" : "neutral"}>{c}</Pill>
                  </button>
                ))}
              </div>

              <label className="text-xs font-semibold text-ink">กลุ่มเป้าหมาย</label>
              <div className="flex gap-2 flex-wrap">
                {TARGET_AUDIENCES.map((a) => (
                  <button key={a} onClick={() => setTargetAudience((cur) => toggleInArray(cur, a))}>
                    <Pill tone={targetAudience.includes(a) ? "amber" : "neutral"}>{a}</Pill>
                  </button>
                ))}
              </div>

              <label className="text-xs font-semibold text-ink">รูปแบบการเรียน</label>
              <div className="flex gap-2 flex-wrap">
                {FORMATS.map((f) => (
                  <button key={f} onClick={() => setFormats((cur) => toggleInArray(cur, f))}>
                    <Pill tone={formats.includes(f) ? "amber" : "neutral"}>{f}</Pill>
                  </button>
                ))}
              </div>

              <div className="flex gap-3">
                <div>
                  <label className="text-xs font-semibold text-ink block mb-1">ระยะเวลาเรียน</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={0}
                      value={durationHours}
                      onChange={(e) => setDurationHours(Number(e.target.value))}
                      className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                      style={{ width: 90 }}
                    />
                    <select
                      value={durationUnit}
                      onChange={(e) => setDurationUnit(e.target.value as "hours" | "days")}
                      className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                    >
                      <option value="hours">ชั่วโมง</option>
                      <option value="days">วัน</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-semibold text-ink block mb-1">Version รายวิชา</label>
                  <input
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    placeholder="v1.0"
                    className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                    style={{ width: 120 }}
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-ink block mb-1">คะแนนผ่าน (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={passScore}
                    onChange={(e) => setPassScore(Number(e.target.value))}
                    className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                    style={{ width: 90 }}
                  />
                </div>
              </div>

              <div className="flex gap-3">
                <div className="flex-1">
                  <label className="text-xs font-semibold text-ink block mb-1">เจ้าของรายวิชา (Keycloak user id)</label>
                  <input
                    value={ownerUserId}
                    onChange={(e) => setOwnerUserId(e.target.value)}
                    placeholder="ผู้รับผิดชอบเนื้อหา"
                    className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                  />
                </div>
                <div className="flex-1">
                  <label className="text-xs font-semibold text-ink block mb-1">ผู้ตรวจสอบ (Keycloak user id)</label>
                  <input
                    value={reviewerUserId}
                    onChange={(e) => setReviewerUserId(e.target.value)}
                    placeholder="Manager / Admin"
                    className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {active === 1 && (
          <UploadContentStep existingCourses={existingCourses} preselectedCourseId={createdCourseId ?? undefined} />
        )}

        {active === 2 && (
          <QuizBuilderStep existingCourses={existingCourses} preselectedCourseId={createdCourseId ?? undefined} />
        )}

        {active === 3 && (
          <div className="flex flex-col gap-5">
            <PracticalBuilderStep existingCourses={existingCourses} preselectedCourseId={createdCourseId ?? undefined} />
            <div className="border-t border-gray-100 pt-4">
              <div className="flex items-center gap-1.5 mb-2">
                <Sparkles size={14} className="text-teal" />
                <div className="text-[12.5px] font-bold text-ink">แท็กทักษะของรายวิชา (Competency Framework)</div>
              </div>
              <CompetencyTagStep selectedTags={skillTags} onChange={handleSkillTagsChange} />
            </div>
          </div>
        )}

        {active === 4 && <MandatoryRuleStep existingCourses={existingCourses} />}

        {active === 5 && (
          <div className="flex flex-col gap-5">
            <ContentReviewStep existingCourses={existingCourses} preselectedCourseId={createdCourseId ?? undefined} />
            <label className="flex items-center gap-2 text-[13px] text-ink cursor-pointer border-t border-gray-100 pt-4">
              <input type="checkbox" checked={contentReviewed} onChange={(e) => setContentReviewed(e.target.checked)} />
              ฉันได้ตรวจสอบเนื้อหา (วิดีโอ/เอกสาร/แบบทดสอบ) ของรายวิชานี้เรียบร้อยแล้ว และยืนยันว่าพร้อมเผยแพร่
            </label>
          </div>
        )}

        {active === 6 && (
          <div className="flex flex-col gap-5">
            <PublishCourseStep existingCourses={existingCourses} preselectedCourseId={createdCourseId ?? undefined} />
          </div>
        )}
      </div>

      {/* Workflow 31 ("Publish หลักสูตร") — การเผยแพร่จริงย้ายไปอยู่ในปุ่ม
          ของ PublishCourseStep เอง (ผ่านเช็คลิสต์ความครบถ้วนก่อนเท่านั้น) ปุ่ม
          ท้าย wizard นี้เดิมกด publish ตรงๆ โดยไม่สนเช็คลิสต์เลย — ตอนนี้ที่
          step สุดท้ายจึงเป็นแค่ "เสร็จสิ้น" พาไปหน้ารายการวิชาแทน */}
      <div className="flex justify-end mt-5">
        <button
          onClick={active === 6 ? () => router.push("/admin/courses") : handleNext}
          disabled={
            active === 0
              ? creatingCourse || !shortname.trim() || !fullname.trim()
              : active === 5 && !contentReviewed
          }
          className="rounded-xl px-6 py-3 bg-primary text-primary-fg text-[13.5px] font-bold disabled:opacity-50"
        >
          {active === 6
            ? "เสร็จสิ้น — ไปหน้ารายการวิชา"
            : active === 0 && creatingCourse
            ? "กำลังสร้างรายวิชา..."
            : "บันทึกและไปขั้นตอนถัดไป"}
        </button>
      </div>
    </div>
  );
}
