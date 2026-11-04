"use client";

import { useEffect, useState } from "react";
import { Eye, FileCheck2, History, MessageSquare, Send, ShieldCheck } from "lucide-react";
import { api, Course, CONTENT_REVIEW_CHECKLIST, ContentFile, ContentReview, ReviewStatus, REVIEW_STATUS_META } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { courseLabel } from "@/lib/course-name";

// "ผล Review" ที่กดส่งได้จริง — ต่างจาก STATUS_OPTIONS เดิมที่รวม "pending"
// ด้วย (pending คือค่าตั้งต้นของรอบใหม่ ไม่ใช่ผลตรวจที่เลือกส่งได้)
const RESULT_OPTIONS: ReviewStatus[] = ["passed", "needs_minor_fix", "needs_fix", "rejected"];

function formatDate(iso?: string): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleDateString("th-TH", { year: "numeric", month: "short", day: "numeric" });
}

function formatDateTime(iso?: string): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("th-TH", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function ContentReviewStep({
  existingCourses,
  preselectedCourseId,
}: {
  existingCourses: Course[];
  preselectedCourseId?: string;
}) {
  const [courseId, setCourseId] = useState(preselectedCourseId ?? "");
  useEffect(() => {
    if (preselectedCourseId) setCourseId(preselectedCourseId);
  }, [preselectedCourseId]);

  const [course, setCourse] = useState<Course | null>(null);
  const [contentFiles, setContentFiles] = useState<ContentFile[]>([]);
  const [history, setHistory] = useState<ContentReview[]>([]);
  const [loading, setLoading] = useState(false);

  // Workflow 30 ขั้นตอน "ส่ง Review" + "เลือก Reviewer" — Course Owner action
  const [reviewerId, setReviewerId] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Workflow 30 ขั้นตอน "ตรวจเนื้อหา" -> "ผล Review" — Reviewer action, ต่อ
  // รอบที่ยัง pending อยู่เท่านั้น
  const [checklist, setChecklist] = useState<Record<string, boolean>>({});
  const [comment, setComment] = useState("");
  const [resultStatus, setResultStatus] = useState<ReviewStatus>("passed");
  const [savingResult, setSavingResult] = useState(false);
  const [resultError, setResultError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const load = () => {
    if (!courseId) {
      setCourse(null);
      setHistory([]);
      return;
    }
    setLoading(true);
    Promise.all([
      api.courses.get(courseId),
      api.content.listFilesForCourse(courseId).catch(() => []),
      api.contentReviews.listForCourse(courseId).catch(() => []),
    ])
      .then(([c, files, reviews]) => {
        setCourse(c);
        setContentFiles(files);
        setHistory(reviews);
        setReviewerId(c.reviewerUserId ?? "");
        const pending = reviews.find((r) => r.status === "pending");
        setChecklist(pending?.checklist ?? {});
        setComment("");
        setResultStatus("passed");
      })
      .finally(() => setLoading(false));
  };
  useEffect(load, [courseId]);

  // "ผู้สร้างเนื้อหา" (content creator) is a per-uploaded-file concept
  // (ContentFile.ownerUserId), distinct from the course-level "เจ้าของ
  // รายวิชา" (CourseMeta.ownerUserId) set in the wizard's metadata step.
  const contentCreators = [...new Set(contentFiles.map((f) => f.ownerUserId).filter((v): v is string => !!v))];

  const latestReview = history[0] ?? null;
  const pendingReview = latestReview?.status === "pending" ? latestReview : null;
  const isSelfReview = (review: ContentReview) => {
    const actorId = review.status === "pending" ? review.reviewerId : review.reviewedBy;
    return !!actorId && (actorId === review.submittedBy || actorId === course?.ownerUserId);
  };
  const selectedSelfReview = !!reviewerId.trim() && reviewerId.trim() === course?.ownerUserId;

  // Workflow 30 ขั้นตอน "ส่ง Review" (รอบแรก) / "ส่ง Review ใหม่" (หลังแก้ไข
  // จาก Revision Required) — ปุ่มเดียวกัน สร้างรอบใหม่เสมอ
  const handleSubmitForReview = async () => {
    if (!courseId) return;
    setSubmittingReview(true);
    setSubmitError(null);
    try {
      await api.contentReviews.submitForReview({
        courseId,
        reviewerId: reviewerId.trim() || undefined,
        reviewerDisplayName: undefined,
      });
      load();
    } catch (err: any) {
      setSubmitError(err.message);
    } finally {
      setSubmittingReview(false);
    }
  };

  const toggleItem = (key: string) => {
    if (!pendingReview) return;
    const next = { ...checklist, [key]: !checklist[key] };
    setChecklist(next);
    api.contentReviews.updateChecklist(pendingReview.reviewId, next).catch(() => {});
  };

  // "ตรวจ Legal (หากเกี่ยวข้อง)" — ข้ามทั้งกลุ่มเมื่อทำเครื่องหมาย "ไม่
  // เกี่ยวข้อง" ไม่บังคับตรวจครบเหมือน 5 กลุ่มที่เหลือ
  const legalNotApplicable = !!checklist["legal_not_applicable"];
  const countableGroups = CONTENT_REVIEW_CHECKLIST.map((g) => ({
    ...g,
    items: g.title === "ตรวจ Legal (หากเกี่ยวข้อง)" && legalNotApplicable
      ? g.items.filter((it) => it.key === "legal_not_applicable")
      : g.items,
  }));
  const totalItems = countableGroups.reduce((n, g) => n + g.items.length, 0);
  const checkedItems = countableGroups.reduce((n, g) => n + g.items.filter((it) => checklist[it.key]).length, 0);

  const handleSubmitResult = async () => {
    if (!pendingReview) return;
    setSavingResult(true);
    setResultError(null);
    setSavedNotice(null);
    try {
      await api.contentReviews.submitResult(pendingReview.reviewId, { status: resultStatus, comment: comment.trim() || undefined });
      setSavedNotice(resultStatus === "passed" ? "อนุมัติแล้ว — พร้อมเผยแพร่" : "ส่งกลับให้ผู้สร้างแก้ไขแล้ว");
      load();
    } catch (err: any) {
      setResultError(err.message);
    } finally {
      setSavingResult(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <label className="text-[10.5px] text-muted block mb-1">รายวิชาที่จะตรวจสอบ</label>
        <select
          value={courseId}
          onChange={(e) => setCourseId(e.target.value)}
          className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
          style={{ width: 320 }}
        >
          <option value="">— เลือกรายวิชา —</option>
          {existingCourses.map((c) => (
            <option key={c.courseId} value={c.courseId}>
              {courseLabel(c)}
            </option>
          ))}
        </select>
      </div>

      {!courseId && <div className="text-[12px] text-muted">เลือกรายวิชาเพื่อเริ่มตรวจสอบเนื้อหา</div>}
      {loading && <div className="text-[12px] text-muted">กำลังโหลด...</div>}

      {course && !loading && (
        <>
          {/* Course summary card */}
          <div className="rounded-xl border border-gray-200 p-4 flex flex-wrap gap-x-8 gap-y-2">
            <div>
              <div className="text-[10px] text-muted">รหัสวิชา</div>
              <div className="text-[13px] font-bold text-ink">{course.code}</div>
            </div>
            <div>
              <div className="text-[10px] text-muted">ชื่อรายวิชา</div>
              <div className="text-[13px] font-bold text-ink">{course.titleTh || course.title}</div>
            </div>
            <div>
              <div className="text-[10px] text-muted">ผู้สร้างเนื้อหา</div>
              <div className="text-[13px] text-ink">{contentCreators.length > 0 ? contentCreators.join(", ") : "-"}</div>
            </div>
            <div>
              <div className="text-[10px] text-muted">เวอร์ชัน</div>
              <div className="text-[13px] text-ink">{course.version}</div>
            </div>
            <div>
              <div className="text-[10px] text-muted">สถานะรายวิชา</div>
              <Pill tone={course.status === "ready" ? "teal" : course.status === "needs_revision" ? "red" : "neutral"}>
                {course.status === "draft" && "ร่าง"}
                {course.status === "review" && "รอตรวจสอบ"}
                {course.status === "ready" && "พร้อมเผยแพร่"}
                {course.status === "published" && "เผยแพร่แล้ว"}
                {course.status === "needs_revision" && "ต้องแก้ไข"}
              </Pill>
            </div>
          </div>

          {/* Workflow 30 ขั้นตอน "ส่ง Review" + "เลือก Reviewer" */}
          <div className="rounded-xl border border-gray-200 p-4">
            <div className="text-[12.5px] font-bold text-ink mb-2 flex items-center gap-1.5">
              <Send size={15} className="text-teal" /> ส่ง Review
            </div>
            {pendingReview ? (
              <div className="text-[12px] text-muted">
                กำลังรอผลตรวจรอบที่ {pendingReview.roundNumber} ({pendingReview.reviewerDisplayName ?? pendingReview.reviewerId ?? "ยังไม่ได้เลือก Reviewer"}) —
                ส่งเมื่อ {formatDateTime(pendingReview.submittedAt)}
              </div>
            ) : (
              <>
                <div className="text-[11px] text-muted mb-2">
                  {history.length === 0
                    ? "ยังไม่เคยส่งตรวจ — ส่งครั้งแรก"
                    : `ส่ง Review ใหม่ (รอบที่ ${history.length + 1}) หลังแก้ไขจากผลตรวจล่าสุด`}
                </div>
                <div className="flex items-end gap-2 flex-wrap">
                  <div>
                    <label className="text-[10.5px] text-muted block mb-1">Reviewer (Keycloak user id)</label>
                    <input
                      value={reviewerId}
                      onChange={(e) => setReviewerId(e.target.value)}
                      placeholder="Admin (Keycloak user id)"
                      className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                      style={{ width: 260 }}
                    />
                  </div>
                  <button
                    onClick={handleSubmitForReview}
                    disabled={submittingReview}
                    className="rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-semibold disabled:opacity-50"
                  >
                    {submittingReview ? "กำลังส่ง..." : history.length === 0 ? "ส่ง Review" : "ส่ง Review ใหม่"}
                  </button>
                </div>
                {selectedSelfReview && <div role="alert" className="text-[11px] text-amber mt-2">ตรวจงานตนเอง: Admin ต้องเป็นผู้ตรวจที่มอบหมายและตรวจหลักฐานครบทุกข้อ ระบบจะบันทึกบัญชีผู้อนุมัติจริง</div>}
                {submitError && <div className="text-[11px] text-red mt-1.5">{submitError}</div>}
              </>
            )}
          </div>

          {/* Workflow 30 ขั้นตอน "ตรวจเนื้อหา" -> "ผล Review" — ต่อรอบที่ pending เท่านั้น */}
          {pendingReview && (
            <>
              {isSelfReview(pendingReview) && <div role="alert" className="text-[11px] text-amber">ตรวจงานตนเอง: ผู้ตรวจที่มอบหมายเป็นเจ้าของวิชาหรือผู้ส่งตรวจ ต้องตรวจหลักฐานจริงครบทุกข้อ</div>}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="text-[12.5px] font-bold text-ink">Checklist ตรวจสอบเนื้อหา (รอบที่ {pendingReview.roundNumber})</div>
                  <div className="text-[11.5px] text-muted">{checkedItems} / {totalItems} ผ่าน</div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {CONTENT_REVIEW_CHECKLIST.map((group) => {
                    const isLegalSkipped = group.title === "ตรวจ Legal (หากเกี่ยวข้อง)" && legalNotApplicable;
                    const groupChecked = group.items.filter((it) => checklist[it.key]).length;
                    return (
                      <div key={group.title} className={`rounded-xl border border-gray-200 p-3 ${isLegalSkipped ? "opacity-60" : ""}`}>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[12px] font-bold text-ink">{group.title}</span>
                          <span className="text-[10.5px] text-muted">
                            {isLegalSkipped ? "ข้าม" : `${groupChecked} / ${group.items.length} ผ่าน`}
                          </span>
                        </div>
                        <div className="flex flex-col gap-1.5">
                          {group.items.map((item) => (
                            <label
                              key={item.key}
                              className={`flex items-center gap-2 text-[12px] text-ink cursor-pointer ${
                                isLegalSkipped && item.key !== "legal_not_applicable" ? "opacity-50 pointer-events-none" : ""
                              }`}
                            >
                              <input type="checkbox" checked={!!checklist[item.key]} onChange={() => toggleItem(item.key)} />
                              {item.label}
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-[12.5px] font-bold text-ink mb-2 flex items-center gap-1.5">
                  <Eye size={15} className="text-teal" /> Preview & Test
                </div>
                <div className="flex gap-2 flex-wrap">
                  <a href={`/course/${course.courseId}`} target="_blank" rel="noreferrer"
                    className="rounded-lg px-3 py-2 border border-gray-200 text-[12px] font-semibold text-ink hover:bg-gray-50">
                    Preview Course
                  </a>
                  <a href={`/learning/${course.courseId}`} target="_blank" rel="noreferrer"
                    className="rounded-lg px-3 py-2 border border-gray-200 text-[12px] font-semibold text-ink hover:bg-gray-50">
                    Preview บทเรียน & แบบทดสอบ
                  </a>
                </div>
              </div>

              <div>
                <div className="text-[12.5px] font-bold text-ink mb-2 flex items-center gap-1.5">
                  <MessageSquare size={15} className="text-teal" /> ผล Review
                </div>
                <label className="text-[10.5px] text-muted block mb-1">ผลการตรวจสอบ</label>
                <select
                  value={resultStatus}
                  onChange={(e) => setResultStatus(e.target.value as ReviewStatus)}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] mb-1"
                >
                  {RESULT_OPTIONS.map((s) => (
                    <option key={s} value={s} disabled={s === "passed" && checkedItems < totalItems}>
                      {REVIEW_STATUS_META[s].label}
                    </option>
                  ))}
                </select>
                {checkedItems < totalItems && (
                  <div className="text-[11px] text-amber mb-2">
                    ต้องผ่าน checklist ครบ {totalItems} ข้อก่อนจึงจะเลือก "Approved" ได้ (ตอนนี้ {checkedItems}/{totalItems})
                  </div>
                )}
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="ความคิดเห็นของผู้ตรวจสอบ เช่น หัวข้อที่ต้องแก้ไข (ส่งกลับผู้สร้างพร้อมผลตรวจ)"
                  rows={3}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                />
                <div className="flex items-center gap-3 mt-2">
                  <button
                    onClick={handleSubmitResult}
                    disabled={savingResult}
                    className="rounded-lg px-4 py-2 bg-primary text-primary-fg text-[12.5px] font-semibold disabled:opacity-50"
                  >
                    {savingResult ? "กำลังบันทึก..." : "ส่งผลประเมิน"}
                  </button>
                  {savedNotice && <span className="text-[11.5px] text-teal">{savedNotice}</span>}
                </div>
                {resultError && <div className="text-[11px] text-red mt-1.5">{resultError}</div>}
              </div>
            </>
          )}

          {/* ประวัติทุกรอบ — Workflow 30's "แก้ไข -> ส่ง Review ใหม่" loop เก็บทุกรอบไว้ */}
          {history.length > 0 && (
            <div>
              <div className="text-[12.5px] font-bold text-ink mb-2 flex items-center gap-1.5">
                <History size={15} className="text-teal" /> ประวัติการตรวจ ({history.length} รอบ)
              </div>
              <div className="flex flex-col gap-2">
                {history.map((r) => (
                  <div key={r.reviewId} className="rounded-lg bg-surface px-3 py-2.5 flex items-center justify-between gap-3 flex-wrap">
                    <div className="text-[12px]">
                      <span className="font-semibold text-ink">รอบที่ {r.roundNumber}</span>
                      {isSelfReview(r) && <span className="ml-2 text-amber">ตรวจงานตนเอง (Admin self-review)</span>}
                      <span className="text-muted"> — ส่งโดย {r.submittedByDisplayName ?? r.submittedBy} เมื่อ {formatDate(r.submittedAt)}</span>
                      {r.reviewerDisplayName && <span className="text-muted"> · Reviewer: {r.reviewerDisplayName}</span>}
                      {r.reviewedAt && (
                        <div className="text-[11px] text-muted mt-0.5 flex items-center gap-1">
                          <FileCheck2 size={12} /> ตรวจโดย {r.reviewedByDisplayName ?? r.reviewedBy} เมื่อ {formatDate(r.reviewedAt)}
                          {r.comment && <span> — {r.comment}</span>}
                        </div>
                      )}
                    </div>
                    <Pill tone={REVIEW_STATUS_META[r.status].tone}>{REVIEW_STATUS_META[r.status].label}</Pill>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center gap-3 rounded-xl p-4 bg-amberbg">
            <ShieldCheck size={20} className="text-muted" />
            <span className="text-[13px]" style={{ color: "rgb(var(--c-amberfg))" }}>
              ต้องตรวจสอบเนื้อหา วิดีโอ เอกสาร แบบทดสอบ และเงื่อนไขการเรียนให้ครบถ้วนก่อน Approve
            </span>
          </div>
        </>
      )}
    </div>
  );
}
