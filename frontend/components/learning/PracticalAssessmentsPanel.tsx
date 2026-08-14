"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Clock, FlaskConical, Paperclip, XCircle } from "lucide-react";
import { api, PracticalAssessment, PracticalAttempt } from "@/lib/api";

// Workflow 19 (Lab/Assignment) ฝั่งผู้เรียน: เปิดกิจกรรม → ทำ Lab/Assignment
// → แนบไฟล์หรือกรอกคำตอบ → ส่ง Submission. Only ever fetches published
// assessments (backend already filters drafts out for non-staff callers).
export function PracticalAssessmentsPanel({ courseId }: { courseId: string }) {
  const [assessments, setAssessments] = useState<PracticalAssessment[]>([]);
  const [attempts, setAttempts] = useState<PracticalAttempt[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    Promise.all([api.practical.listForCourse(courseId), api.practical.myAttempts(courseId)])
      .then(([a, t]) => {
        setAssessments(a);
        setAttempts(t);
      })
      .finally(() => setLoading(false));
  };
  useEffect(load, [courseId]);

  if (loading || assessments.length === 0) return null;

  return (
    <div className="rounded-2xl border border-gray-200 p-5 mb-4">
      <div className="flex items-center gap-2 mb-3">
        <FlaskConical size={16} className="text-teal" />
        <span className="text-[13.5px] font-bold text-ink">งานปฏิบัติ (Lab / Assignment)</span>
      </div>
      <div className="flex flex-col gap-3">
        {assessments.map((a) => (
          <PracticalAssessmentCard
            key={a.assessmentId}
            assessment={a}
            attempts={attempts.filter((t) => t.assessmentId === a.assessmentId)}
            onSubmitted={load}
          />
        ))}
      </div>
    </div>
  );
}

function PracticalAssessmentCard({
  assessment,
  attempts,
  onSubmitted,
}: {
  assessment: PracticalAssessment;
  attempts: PracticalAttempt[];
  onSubmitted: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [submissionText, setSubmissionText] = useState("");
  const [submissionLink, setSubmissionLink] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const latest = [...attempts].sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())[0];
  const passed = attempts.some((t) => t.status === "passed");

  const handleSubmit = async () => {
    if (!submissionText.trim() && !submissionLink.trim()) {
      setError("ต้องแนบคำอธิบายงานหรือลิงก์หลักฐานอย่างน้อยหนึ่งอย่าง");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const attempt = await api.practical.submit(assessment.assessmentId, {
        submissionText: submissionText.trim() || undefined,
        submissionLink: submissionLink.trim() || undefined,
      });
      if (file) {
        const form = new FormData();
        form.append("file", file);
        await api.practical.attachments.upload(attempt.attemptId, form);
      }
      setSubmissionText("");
      setSubmissionLink("");
      setFile(null);
      onSubmitted();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-xl border border-gray-200 p-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="text-[13px] font-semibold text-ink">{assessment.title}</div>
        <div className="flex items-center gap-2">
          {assessment.isRequired && (
            <span className="text-[10px] font-bold text-amber bg-amberbg rounded-full px-2 py-0.5">บังคับ (gate certificate)</span>
          )}
          {passed ? (
            <span className="flex items-center gap-1 text-[11.5px] font-semibold text-teal">
              <CheckCircle2 size={13} /> ผ่านแล้ว
            </span>
          ) : latest?.status === "submitted" ? (
            <span className="flex items-center gap-1 text-[11.5px] font-semibold text-amber">
              <Clock size={13} /> รอตรวจ
            </span>
          ) : latest?.status === "failed" ? (
            <span className="flex items-center gap-1 text-[11.5px] font-semibold text-red">
              <XCircle size={13} /> ไม่ผ่าน — ส่งใหม่ได้
            </span>
          ) : null}
        </div>
      </div>

      <button onClick={() => setExpanded((v) => !v)} className="text-[11.5px] text-teal underline mt-1.5">
        {expanded ? "ซ่อนรายละเอียด" : "ดูรายละเอียด / ส่งงาน"}
      </button>

      {expanded && (
        <div className="mt-3 flex flex-col gap-2 border-t border-gray-100 pt-3">
          <div>
            <span className="text-[11px] font-semibold text-muted">คำสั่ง: </span>
            <span className="text-[12.5px] text-ink whitespace-pre-line">{assessment.instructions}</span>
          </div>
          {assessment.expectedResult && (
            <div>
              <span className="text-[11px] font-semibold text-muted">ผลลัพธ์ที่คาดหวัง: </span>
              <span className="text-[12.5px] text-ink whitespace-pre-line">{assessment.expectedResult}</span>
            </div>
          )}
          <div>
            <span className="text-[11px] font-semibold text-muted">สิ่งที่ต้องส่ง: </span>
            <span className="text-[12.5px] text-ink whitespace-pre-line">{assessment.deliverables}</span>
          </div>
          {assessment.passCriteria && (
            <div>
              <span className="text-[11px] font-semibold text-muted">เกณฑ์ผ่าน: </span>
              <span className="text-[12.5px] text-ink whitespace-pre-line">{assessment.passCriteria}</span>
            </div>
          )}
          <div className="text-[11px] text-muted">
            คะแนนเต็ม {assessment.maxScore}
            {latest?.score !== null && latest?.score !== undefined ? ` — ล่าสุดได้ ${latest.score} คะแนน` : ""}
          </div>
          {latest?.reviewerComment && (
            <div className="rounded-lg bg-gray-50 px-2.5 py-1.5 text-[11.5px] text-ink">Feedback ผู้ตรวจ: {latest.reviewerComment}</div>
          )}

          {!passed && (
            <div className="flex flex-col gap-2 mt-1">
              <textarea
                value={submissionText}
                onChange={(e) => setSubmissionText(e.target.value)}
                rows={2}
                placeholder="อธิบายสิ่งที่ทำ/ผลลัพธ์ที่ได้"
                className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
              />
              <input
                value={submissionLink}
                onChange={(e) => setSubmissionLink(e.target.value)}
                placeholder="ลิงก์หลักฐาน (ถ้ามี)"
                className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
              />
              <label className="flex items-center gap-2 text-[11.5px] text-muted cursor-pointer">
                <Paperclip size={13} />
                {file ? file.name : "แนบไฟล์ (screenshot/เอกสาร) — ไม่บังคับ"}
                <input type="file" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </label>
              {error && <div className="text-[11.5px] text-red">{error}</div>}
              <button
                onClick={handleSubmit}
                disabled={submitting}
                className="self-start rounded-lg px-3 py-1.5 bg-teal text-white text-[12px] font-bold disabled:opacity-50"
              >
                {submitting ? "กำลังส่ง..." : "ส่งงาน"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
