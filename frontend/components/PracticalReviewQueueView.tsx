"use client";

import { useEffect, useState } from "react";
import { Download, Paperclip } from "lucide-react";
import { api, PracticalAssessment, PracticalAttempt, PracticalAttemptAttachment, PracticalRubricScore } from "@/lib/api";
import { safeDisplayName } from "@/lib/displayName";

// คิวตรวจงานปฏิบัติ (Workflow 19 ฝั่ง Reviewer): Reviewer ตรวจผลงาน → ให้
// คะแนนตาม Rubric → บันทึก Feedback → อัปเดต Practical Score (สถานะ
// passed/failed ตัดสินการออก certificate; score ถูกบันทึกที่ backend เสมอ
// ไม่ว่าจะมี rubric หรือไม่). ใช้ร่วมกันทั้งหน้า manager และ admin.
export function PracticalReviewQueueView() {
  const [assessmentsById, setAssessmentsById] = useState<Map<string, PracticalAssessment>>(new Map());
  const [pending, setPending] = useState<PracticalAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    api.practical
      .pendingAttempts()
      .then(async (attempts) => {
        setPending(attempts);
        const courseIds = [...new Set(attempts.map((a) => a.courseId))];
        const lists = await Promise.all(courseIds.map((c) => api.practical.listForCourse(c)));
        const map = new Map<string, PracticalAssessment>();
        lists.flat().forEach((a) => map.set(a.assessmentId, a));
        setAssessmentsById(map);
      })
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  if (loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <div className="text-xl font-bold text-ink mb-1">ตรวจงานปฏิบัติ (Lab / Assignment)</div>
      <div className="text-[12.5px] text-muted mb-6">
        คิวรอตรวจ เรียงจากส่งมาก่อนไปหลัง — ตัดสินผ่าน/ไม่ผ่าน ให้คะแนนตาม Rubric (ถ้ามี) และบันทึก Feedback ให้ผู้เรียน
      </div>

      <div className="text-[13px] font-semibold text-ink mb-2">รอตรวจ ({pending.length})</div>
      {pending.length === 0 && <div className="text-[12.5px] text-muted">ไม่มีงานค้างตรวจ</div>}
      {pending.map((attempt) => (
        <PendingAttemptCard
          key={attempt.attemptId}
          attempt={attempt}
          assessment={assessmentsById.get(attempt.assessmentId)}
          reviewing={reviewingId === attempt.attemptId}
          onStartReview={() => setReviewingId(attempt.attemptId)}
          onCancel={() => setReviewingId(null)}
          onReviewed={() => {
            setReviewingId(null);
            load();
          }}
        />
      ))}
    </div>
  );
}

function PendingAttemptCard({
  attempt,
  assessment,
  reviewing,
  onStartReview,
  onCancel,
  onReviewed,
}: {
  attempt: PracticalAttempt;
  assessment?: PracticalAssessment;
  reviewing: boolean;
  onStartReview: () => void;
  onCancel: () => void;
  onReviewed: () => void;
}) {
  const [attachments, setAttachments] = useState<PracticalAttemptAttachment[]>([]);
  const [comment, setComment] = useState("");
  const [flatScore, setFlatScore] = useState<number | "">("");
  const [rubricPoints, setRubricPoints] = useState<Record<number, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!reviewing) return;
    api.practical.attachments.list(attempt.attemptId).then(setAttachments);
  }, [reviewing, attempt.attemptId]);

  const hasRubric = !!assessment?.rubric?.length;
  const rubricTotal = hasRubric ? (assessment!.rubric ?? []).reduce((sum, _, i) => sum + (rubricPoints[i] ?? 0), 0) : 0;

  const downloadAttachment = async (a: PracticalAttemptAttachment) => {
    const blob = await api.practical.attachments.download(a.attachmentId);
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const decide = async (status: "passed" | "failed") => {
    setSubmitting(true);
    setError(null);
    try {
      const rubricScores: PracticalRubricScore[] | undefined = hasRubric
        ? (assessment!.rubric ?? []).map((r, i) => ({ criterion: r.criterion, points: rubricPoints[i] ?? 0, maxPoints: r.maxPoints }))
        : undefined;
      await api.practical.review(attempt.attemptId, {
        status,
        comment: comment || undefined,
        score: !hasRubric && flatScore !== "" ? Number(flatScore) : undefined,
        rubricScores,
      });
      onReviewed();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-xl border border-gray-200 p-4 mb-3">
      <div className="text-[13px] text-ink">
        <b>{assessment?.title ?? "งานปฏิบัติ"}</b> — รายวิชา {attempt.courseId}
      </div>
      <div className="text-[12px] text-muted mt-1">
        ผู้ส่ง: {safeDisplayName(attempt.userDisplayName)} · ส่งเมื่อ {new Date(attempt.submittedAt).toLocaleString("th-TH")}
      </div>
      {attempt.submissionText && <div className="text-[12.5px] text-ink mt-2 whitespace-pre-line">{attempt.submissionText}</div>}
      {attempt.submissionLink && (
        <a href={attempt.submissionLink} target="_blank" rel="noreferrer" className="text-[12.5px] text-teal underline break-all block mt-1">
          {attempt.submissionLink}
        </a>
      )}

      {reviewing ? (
        <div className="mt-3 flex flex-col gap-3 border-t border-gray-100 pt-3">
          {assessment && (
            <div className="rounded-lg bg-gray-50 px-3 py-2 text-[11.5px] text-muted flex flex-col gap-1">
              <div><b>เกณฑ์ผ่าน:</b> {assessment.passCriteria || "—"}</div>
              <div><b>ผลลัพธ์ที่คาดหวัง:</b> {assessment.expectedResult || "—"}</div>
            </div>
          )}

          {attachments.length > 0 && (
            <div className="flex flex-col gap-1">
              <div className="text-[11px] font-semibold text-muted">ไฟล์แนบ</div>
              {attachments.map((a) => (
                <button
                  key={a.attachmentId}
                  onClick={() => downloadAttachment(a)}
                  className="flex items-center gap-1.5 text-[12px] text-ink hover:underline self-start"
                >
                  <Paperclip size={12} className="text-muted" /> {a.fileName} <Download size={12} className="text-muted" />
                </button>
              ))}
            </div>
          )}

          {hasRubric ? (
            <div className="flex flex-col gap-1.5">
              <div className="text-[11px] font-semibold text-muted">ให้คะแนนตาม Rubric</div>
              {(assessment!.rubric ?? []).map((r, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="flex-1 text-[12px] text-ink">{r.criterion}</span>
                  <input
                    type="number"
                    min={0}
                    max={r.maxPoints}
                    value={rubricPoints[i] ?? ""}
                    onChange={(e) => setRubricPoints((p) => ({ ...p, [i]: Number(e.target.value) }))}
                    className="rounded-lg border border-gray-200 px-2 py-1 text-[12px]"
                    style={{ width: 70 }}
                  />
                  <span className="text-[11px] text-muted">/ {r.maxPoints}</span>
                </div>
              ))}
              <div className="text-[11.5px] font-semibold text-ink">รวม {rubricTotal} / {assessment!.maxScore}</div>
            </div>
          ) : (
            <div>
              <label className="text-[11px] font-semibold text-muted block mb-1">คะแนน (เต็ม {assessment?.maxScore ?? 100})</label>
              <input
                type="number"
                min={0}
                max={assessment?.maxScore}
                value={flatScore}
                onChange={(e) => setFlatScore(e.target.value === "" ? "" : Number(e.target.value))}
                className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px]"
                style={{ width: 100 }}
              />
            </div>
          )}

          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            placeholder="Feedback ให้ผู้เรียน"
            className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
          />
          {error && <div className="text-[11.5px] text-red">{error}</div>}
          <div className="flex gap-2">
            <button onClick={() => decide("passed")} disabled={submitting} className="rounded-lg px-3 py-1.5 bg-teal text-white text-[12px] font-semibold disabled:opacity-50">
              ผ่าน
            </button>
            <button onClick={() => decide("failed")} disabled={submitting} className="rounded-lg px-3 py-1.5 bg-red text-white text-[12px] font-semibold disabled:opacity-50">
              ไม่ผ่าน
            </button>
            <button onClick={onCancel} className="rounded-lg px-3 py-1.5 border border-gray-200 text-[12px] font-semibold">
              ยกเลิก
            </button>
          </div>
        </div>
      ) : (
        <button onClick={onStartReview} className="mt-3 text-[12.5px] font-semibold text-ink underline">
          ตรวจงานนี้
        </button>
      )}
    </div>
  );
}
