"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowRight, ChevronLeft, GitBranch, Pencil, X } from "lucide-react";
import { api, Course, CourseLevel, LearningTrack } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { courseLabel } from "@/lib/course-name";

const STATUS_TONE: Record<Course["status"], "neutral" | "amber" | "teal" | "red"> = {
  draft: "neutral",
  review: "amber",
  ready: "amber",
  published: "teal",
  needs_revision: "red",
};
const STATUS_LABEL: Record<Course["status"], string> = {
  draft: "ร่าง",
  review: "รอตรวจสอบ",
  ready: "พร้อมเผยแพร่",
  published: "เผยแพร่แล้ว",
  needs_revision: "ต้องแก้ไข",
};

const LEVEL_OPTIONS: { value: CourseLevel; label: string }[] = [
  { value: "101", label: "Level 1 — Foundation" },
  { value: "201", label: "Level 2 — Role-Based Track" },
  { value: "301", label: "Level 3 — Advanced" },
  { value: "401", label: "Level 4 — Certification" },
  { value: "501", label: "Level 5 — Expert" },
];

// แผนที่หลักสูตร (Workflow 9): Program → Level → Track → รายวิชา เรียงตาม
// ลำดับ prerequisite จริง — ประกอบจากข้อมูลที่มีอยู่แล้วทั้งหมด. เดิมเป็น
// read-only ล้วนๆ ตอนนี้แก้ไข Level/Track/Prerequisite ของแต่ละรายวิชาได้
// ตรงนี้เลย (ขั้นตอน "นำรายวิชาเข้าแต่ละ Level" + "กำหนดลำดับการเรียน") ผ่าน
// CoursesService.updateCurriculumPlacement ที่เพิ่มมาใหม่
export default function ProgramCurriculumPage() {
  const params = useParams<{ programId: string }>();
  const router = useRouter();
  const [data, setData] = useState<{
    programId: string;
    programName: string;
    levels: { level: CourseLevel; label: string; tracks: { track: string | null; courses: Course[] }[] }[];
  } | null>(null);
  const [allTracks, setAllTracks] = useState<LearningTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [editLevel, setEditLevel] = useState<CourseLevel>("101");
  const [editTrack, setEditTrack] = useState("");
  const [editPrereq, setEditPrereq] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const load = () => {
    Promise.all([api.programs.curriculum(params.programId), api.learningTracks.list()])
      .then(([d, tracks]) => {
        setData(d);
        setAllTracks(tracks.filter((t) => t.programId === params.programId));
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, [params.programId]);

  if (loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;
  if (error) return <div className="p-8 text-sm text-red">{error}</div>;
  if (!data) return null;

  // รายวิชาทั้งหมดใน Program นี้ (คลี่จากทุก Level/Track) — ใช้เป็นตัวเลือก prerequisite
  const allCoursesInProgram = data.levels.flatMap((l) => l.tracks.flatMap((t) => t.courses));

  const startEdit = (c: Course) => {
    setEditingCourseId(c.courseId);
    setEditLevel(c.level as CourseLevel);
    setEditTrack(c.learningTrack ?? "");
    setEditPrereq(c.prerequisiteCourseId ?? "");
    setEditError(null);
  };

  const saveEdit = async (courseId: string) => {
    setSavingEdit(true);
    setEditError(null);
    try {
      await api.admin.updateCurriculumPlacement(courseId, {
        level: editLevel,
        learningTrack: editTrack,
        prerequisiteCourseId: editPrereq,
      });
      setEditingCourseId(null);
      load();
    } catch (err: any) {
      setEditError(err.message);
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <button onClick={() => router.push("/admin/programs")} className="flex items-center gap-1 mb-5 text-[12.5px] text-muted">
        <ChevronLeft size={13} /> กลับไปจัดการ Program
      </button>

      <div className="text-xl font-bold text-ink mb-1">
        {data.programId} — {data.programName}
      </div>
      <div className="text-[12.5px] text-muted mb-6">
        แผนที่หลักสูตร: Level → Track → รายวิชา (เรียงตามลำดับ prerequisite จริง) — คลิก
        <Pencil size={11} className="inline mx-0.5 -mt-0.5" />
        ที่รายวิชาเพื่อย้าย Level/Track หรือกำหนดลำดับการเรียน
      </div>

      {data.levels.length === 0 && <div className="text-[12.5px] text-muted">ยังไม่มีรายวิชาหรือ Track ใน Program นี้</div>}

      <div className="flex flex-col gap-6">
        {data.levels.map((lvl) => (
          <div key={lvl.level} className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="text-[14px] font-bold text-ink mb-4">{lvl.label}</div>

            <div className={`grid gap-4`} style={{ gridTemplateColumns: `repeat(${lvl.tracks.length}, minmax(0, 1fr))` }}>
              {lvl.tracks.map((t) => (
                <div key={t.track ?? "__none"}>
                  {lvl.tracks.length > 1 && (
                    <div className="flex items-center gap-1.5 mb-2 text-[12px] font-semibold text-teal">
                      <GitBranch size={13} />
                      {t.track ?? "ไม่ระบุ Track"}
                    </div>
                  )}
                  {t.courses.length === 0 && (
                    <div className="text-[11.5px] text-muted rounded-xl border border-dashed border-gray-200 p-3">
                      ยังไม่มีรายวิชาใน Track นี้ — แก้ไขรายวิชาจาก Level/Track อื่นให้มาสังกัดที่นี่ได้
                    </div>
                  )}
                  <div className="flex flex-col gap-2">
                    {t.courses.map((c, i) => (
                      <div key={c.courseId}>
                        {editingCourseId === c.courseId ? (
                          <div className="rounded-xl border border-teal p-3 bg-tealbg">
                            <div className="text-[12.5px] font-semibold text-ink mb-2">
                              {courseLabel(c)}
                            </div>
                            <div className="flex flex-col gap-2">
                              <label className="text-[10.5px] text-muted block">
                                Level
                                <select
                                  value={editLevel}
                                  onChange={(e) => setEditLevel(e.target.value as CourseLevel)}
                                  className="mt-0.5 w-full rounded-lg border border-gray-200 px-2 py-1.5 text-[12px]"
                                >
                                  {LEVEL_OPTIONS.map((l) => (
                                    <option key={l.value} value={l.value}>
                                      {l.label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="text-[10.5px] text-muted block">
                                Track
                                <select
                                  value={editTrack}
                                  onChange={(e) => setEditTrack(e.target.value)}
                                  className="mt-0.5 w-full rounded-lg border border-gray-200 px-2 py-1.5 text-[12px]"
                                >
                                  <option value="">— ไม่ระบุ Track —</option>
                                  {allTracks.map((tr) => (
                                    <option key={tr.trackId} value={tr.name}>
                                      {tr.name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="text-[10.5px] text-muted block">
                                Prerequisite (เรียนก่อนวิชานี้)
                                <select
                                  value={editPrereq}
                                  onChange={(e) => setEditPrereq(e.target.value)}
                                  className="mt-0.5 w-full rounded-lg border border-gray-200 px-2 py-1.5 text-[12px]"
                                >
                                  <option value="">— ไม่มี —</option>
                                  {allCoursesInProgram
                                    .filter((oc) => oc.courseId !== c.courseId)
                                    .map((oc) => (
                                      <option key={oc.courseId} value={oc.courseId}>
                                        {courseLabel(oc)}
                                      </option>
                                    ))}
                                </select>
                              </label>
                            </div>
                            {editError && <div className="text-[11px] text-red mt-2">{editError}</div>}
                            <div className="flex items-center gap-2 mt-2.5">
                              <button
                                onClick={() => saveEdit(c.courseId)}
                                disabled={savingEdit}
                                className="rounded-lg px-3 py-1.5 bg-teal text-white text-[11.5px] font-semibold disabled:opacity-50"
                              >
                                {savingEdit ? "กำลังบันทึก..." : "บันทึก"}
                              </button>
                              <button onClick={() => setEditingCourseId(null)} aria-label="ยกเลิก">
                                <X size={14} className="text-muted" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="rounded-xl border border-gray-200 p-3 hover:bg-gray-50 flex items-start justify-between gap-2">
                            <a href={`/admin/courses`} className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[12.5px] font-semibold text-ink">
                                  {courseLabel(c)}
                                </span>
                                <Pill tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Pill>
                              </div>
                              {c.titleTh && <div className="text-[11px] text-muted mt-0.5">{c.titleTh}</div>}
                            </a>
                            <button onClick={() => startEdit(c)} aria-label="แก้ไข Level/Track/Prerequisite" className="shrink-0 mt-0.5">
                              <Pencil size={13} className="text-muted hover:text-teal" />
                            </button>
                          </div>
                        )}
                        {i < t.courses.length - 1 && (
                          <div className="flex justify-center py-1">
                            <ArrowRight size={13} className="text-gray-500 rotate-90" />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
