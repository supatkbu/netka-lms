"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Award, AlertTriangle, ArrowRight, ClipboardCheck, Download } from "lucide-react";
import { api, Certificate, QuizResultRow } from "@/lib/api";
import { CertificateGapReasons, computeCertificateGap } from "@/lib/certificateGap";
import CertificateCard from "@/components/CertificateCard";
import { Pill } from "@/components/ui/Pill";
import { useEffectiveUserId } from "@/lib/useEffectiveUserId";

type ViewMode = "grid" | "list";

// Workflow 29 ขั้นตอน "แสดงสิ่งที่ยังขาด" — a course this learner has already
// passed (Enrollment.status === "passed") but has no Certificate for yet.
// gap is the same real per-condition breakdown course/[id]/page.tsx shows
// (see lib/certificateGap.ts) — never a guess, only what's verifiable from
// learner-permitted endpoints.
interface PassedNoCertCourse {
  courseId: string;
  courseTitle: string;
  courseCode?: string;
  gap: CertificateGapReasons;
}

export default function CertificatesPage() {
  const { userId, isPreviewing, previewContext } = useEffectiveUserId();
  const subjectName = previewContext?.subjectName;
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [passedNoCert, setPassedNoCert] = useState<PassedNoCertCourse[]>([]);

  // "ผลการสอบ" — one row per course this learner has ANY quiz attempt in
  // (see api.quizAttempts.results / backend QuizService.getResultsForUser).
  // Self-or-admin on the backend; when an admin is previewing another
  // employee (isPreviewing, see useEffectiveUserId), `userId` below is
  // that employee's real id and the backend's admin check lets it through
  // the exact same way api.certificates.forPreview already does.
  const [quizResults, setQuizResults] = useState<QuizResultRow[]>([]);
  const [quizResultsError, setQuizResultsError] = useState<string | null>(null);
  const [downloadingResultsPdf, setDownloadingResultsPdf] = useState(false);
  const [resultsPdfError, setResultsPdfError] = useState<string | null>(null);

  // Wrapped in its own try/catch (rather than the previous bare
  // Promise.all(...).then().finally() with no .catch at all) for two
  // reasons: (1) a rejected api.certificates.mine()/forPreview() call used
  // to silently fall through to the empty-state UI below — indistinguishable
  // from "this learner genuinely has zero certificates" — and (2) with no
  // .catch anywhere in the chain, that rejection surfaced as an unhandled
  // promise rejection in the console instead of a real error being shown.
  // Exposed as `load` (not just inline in useEffect) so the retry button
  // below can call the exact same path instead of duplicating it.
  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [certs, enrollments, courses, quizResultRows] = await Promise.all([
        isPreviewing ? api.certificates.forPreview(userId) : api.certificates.mine(),
        api.enrollments.mine(userId).catch(() => []),
        api.courses.list().catch(() => []),
        api.quizAttempts.results(userId).catch(() => null),
      ]);
      setCertificates(certs);
      setQuizResults(quizResultRows ?? []);
      setQuizResultsError(quizResultRows === null ? "ไม่สามารถโหลดผลการสอบได้ กรุณาลองใหม่" : null);

      // "รายวิชาที่เรียนจบแล้วแต่ยังไม่ได้ใบประกาศนียบัตร" — same real gate
      // order as backend's maybeIssueCertificate()/submit() (see
      // lib/certificateGap.ts). Fetched per missing course rather than
      // guessed, so this section only ever lists a course + reasons it can
      // actually back up from real data.
      const passedCourseIds = enrollments.filter((e) => e.status === "passed").map((e) => e.courseId);
      const missingIds = passedCourseIds.filter((id) => !certs.some((c) => c.courseId === id));
      const details = await Promise.all(
        missingIds.map(async (courseId) => {
          const course = courses.find((c) => c.courseId === courseId);
          const [assessments, attempts, evals] = await Promise.all([
            api.practical.listForCourse(courseId).catch(() => []),
            api.practical.myAttempts(courseId).catch(() => []),
            api.progress.courseEvaluations(userId, courseId).catch(() => []),
          ]);
          const gap = computeCertificateGap(assessments.filter((a) => a.isRequired), attempts, evals.length > 0);
          return { courseId, courseTitle: course?.titleTh || course?.title || courseId, courseCode: course?.code, gap };
        })
      );
      setPassedNoCert(details);
    } catch (err: any) {
      setCertificates([]);
      setPassedNoCert([]);
      setQuizResults([]);
      setQuizResultsError(null);
      setLoadError(err?.message || "ไม่สามารถโหลดข้อมูลใบประกาศนียบัตรได้ กรุณาลองใหม่");
    } finally {
      setLoading(false);
    }
  }, [userId, isPreviewing]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return certificates;
    return certificates.filter(
      (c) => c.courseTitle.toLowerCase().includes(q) || (c.courseCode ?? "").toLowerCase().includes(q)
    );
  }, [certificates, query]);

  const expiringCount = useMemo(() => certificates.filter((c) => c.status === "expiring").length, [certificates]);
  const expiredCount = useMemo(() => certificates.filter((c) => c.status === "expired").length, [certificates]);

  // Certificate PDFs require a Bearer token (see backend's global
  // KeycloakGuard), which a plain <a href target="_blank"> can't attach —
  // that's what made downloading 401. Fetching it as an authenticated blob
  // and opening THAT url instead keeps auth intact while still opening in a
  // new tab like a normal PDF link.
  const openPdf = async (certificateId: string) => {
    setDownloadError(null);
    setDownloadingId(certificateId);
    try {
      const blob = await api.certificates.downloadPdf(certificateId);
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, "_blank");
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    } catch (err: any) {
      setDownloadError(err.message);
    } finally {
      setDownloadingId(null);
    }
  };

  // Same authenticated-blob pattern as openPdf above — used by the
  // "ผลการสอบ" section's Export PDF button below.
  const downloadResultsPdf = async () => {
    if (!userId) return;
    setResultsPdfError(null);
    setDownloadingResultsPdf(true);
    try {
      const blob = await api.quizAttempts.downloadResultsPdf(userId);
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, "_blank");
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    } catch (err: any) {
      setResultsPdfError(err.message);
    } finally {
      setDownloadingResultsPdf(false);
    }
  };

  if (loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;

  return (
    <div className="p-8 max-w-6xl mx-auto">
      {/* Hero header — same ink/amber palette as the certificate face below
          and the real PDF, so the page reads as one cohesive "certificates"
          system instead of a plain list under a plain heading. */}
      <div
        className="relative rounded-2xl overflow-hidden px-6 py-7 mb-6"
        style={{ background: "linear-gradient(135deg, #182a52 0%, #14213D 60%, #101a30 100%)" }}
      >
        <div
          className="absolute -top-16 -right-16 w-56 h-56 rounded-full opacity-20 pointer-events-none"
          style={{ background: "radial-gradient(circle, #C88A00 0%, transparent 70%)" }}
        />
        <div className="relative flex items-center justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <div className="flex items-center justify-center rounded-full bg-amber/15" style={{ width: 30, height: 30 }}>
                <Award size={16} className="text-amber" />
              </div>
              <h1 className="font-bold text-2xl text-white">{subjectName ? `ใบประกาศนียบัตรของ ${subjectName}` : "ใบประกาศนียบัตรของฉัน"}</h1>
            </div>
            <p className="text-[13px]" style={{ color: "#B8C0D4" }}>
              ใบประกาศนียบัตรที่ได้รับจากการผ่านรายวิชาต่างๆ
            </p>
          </div>
          {certificates.length > 0 && (
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="rounded-xl bg-white/10 px-4 py-2.5 text-center min-w-[84px]">
                <div className="text-white text-xl font-bold leading-none">{certificates.length}</div>
                <div className="text-[10.5px] mt-1" style={{ color: "#8792AC" }}>
                  ใบทั้งหมด
                </div>
              </div>
              {expiringCount > 0 && (
                <div className="rounded-xl bg-amber/15 px-4 py-2.5 text-center min-w-[84px]">
                  <div className="text-amber text-xl font-bold leading-none">{expiringCount}</div>
                  <div className="text-[10.5px] text-amber mt-1">ใกล้หมดอายุ</div>
                </div>
              )}
              {expiredCount > 0 && (
                <div className="rounded-xl bg-red/15 px-4 py-2.5 text-center min-w-[84px]">
                  <div className="text-red text-xl font-bold leading-none">{expiredCount}</div>
                  <div className="text-[10.5px] text-red mt-1">หมดอายุแล้ว</div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {expiringCount > 0 && (
        <div className="rounded-xl p-3.5 mb-4 bg-amberbg text-amber text-[12.5px] flex items-center gap-2">
          <AlertTriangle size={15} className="shrink-0" />
          มี {expiringCount} ใบประกาศนียบัตรที่ใกล้หมดอายุ — ต่ออายุด้วยการทำแบบทดสอบซ้ำก่อนหมดเขต
        </div>
      )}

      {downloadError && (
        <div className="rounded-xl p-4 mb-4 bg-redbg text-red text-[13px]">
          เปิดใบประกาศนียบัตรไม่สำเร็จ: {downloadError}
        </div>
      )}

      {/* Workflow 29 ขั้นตอน "แสดงสิ่งที่ยังขาด" — courses already passed
          (Enrollment.status === "passed") with no Certificate yet. Previously
          this explanation existed only once, in the transient quiz-result
          panel, then vanished for good the moment the learner navigated
          away — this is the persistent version. */}
      {passedNoCert.length > 0 && (
        <div className="rounded-xl p-4 mb-4 bg-amberbg">
          <div className="flex items-center gap-2 text-amber font-semibold text-[13px] mb-2.5">
            <AlertTriangle size={15} className="shrink-0" />
            รายวิชาที่เรียนจบแล้วแต่ยังไม่ได้ใบประกาศนียบัตร ({passedNoCert.length})
          </div>
          <div className="flex flex-col gap-2.5">
            {passedNoCert.map((c) => (
              <div key={c.courseId} className="rounded-lg bg-white/70 p-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[13px] font-semibold text-ink">
                    {c.courseCode ? `${c.courseCode} — ` : ""}
                    {c.courseTitle}
                  </span>
                  <a
                    href={`/course/${c.courseId}`}
                    className="inline-flex items-center gap-1 text-[12px] font-semibold text-teal hover:underline shrink-0"
                  >
                    ดูรายละเอียด <ArrowRight size={12} />
                  </a>
                </div>
                {c.gap.outstandingPracticalTitles.length > 0 && (
                  <ul className="list-disc list-inside text-[12.5px] text-muted mt-1.5 space-y-0.5">
                    {c.gap.outstandingPracticalTitles.map((t) => (
                      <li key={t}>ยังต้องทำงานปฏิบัติภาคบังคับให้ผ่าน: {t}</li>
                    ))}
                  </ul>
                )}
                {c.gap.managerApprovalUnknown && (
                  <p className="text-[12.5px] text-muted mt-1.5">
                    หากรายวิชานี้กำหนดให้ต้องมีการประเมินจากหัวหน้างานก่อนออกใบประกาศนียบัตร ยังไม่พบผลการประเมินของผู้เรียนในระบบ
                  </p>
                )}
                {c.gap.outstandingPracticalTitles.length === 0 && !c.gap.managerApprovalUnknown && (
                  <p className="text-[12.5px] text-muted mt-1.5">
                    เงื่อนไขที่ตรวจสอบได้ทั้งหมดครบถ้วนแล้ว — หากคิดว่าควรได้รับใบประกาศนียบัตรแล้ว กรุณาติดต่อผู้ดูแลระบบ
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* "ผลการสอบ" — one row per course this learner has ANY quiz attempt
          in (see api.quizAttempts.results), same "score / pass-fail /
          attempt date" info the admin employee-profile page shows, but
          self-service here. Shown even when the learner has zero
          certificates yet (e.g. still in-progress or failed so far),
          which is exactly when this section is most useful. */}
      <div className="rounded-2xl border border-gray-200 bg-white p-6 mb-4">
        <div className="flex items-center justify-between gap-3 mb-2 flex-wrap">
          <div className="flex items-center gap-2">
            <ClipboardCheck size={18} className="text-teal" />
            <span className="text-[14px] font-bold text-ink">
              {subjectName ? `ผลการสอบของ ${subjectName}` : "ผลการสอบของฉัน"}
            </span>
          </div>
          <button
            onClick={downloadResultsPdf}
            disabled={downloadingResultsPdf || quizResults.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 border border-gray-200 text-[12px] font-semibold text-ink disabled:opacity-50"
          >
            <Download size={13} />
            {downloadingResultsPdf ? "กำลังสร้าง PDF..." : "Export PDF"}
          </button>
        </div>
        <p className="text-[12px] text-muted mb-4">คะแนนและผลสอบ (ผ่าน/ไม่ผ่าน) ทุกรายวิชาที่ทำแบบทดสอบแล้ว</p>
        {resultsPdfError && <p className="text-[12px] text-red mb-3">ดาวน์โหลด PDF ไม่สำเร็จ: {resultsPdfError}</p>}
        {quizResultsError ? (
          <div className="text-[12px] text-red">{quizResultsError}</div>
        ) : quizResults.length === 0 ? (
          <div className="text-[12px] text-muted">
            {subjectName ? `${subjectName} ยังไม่มีประวัติการทำแบบทดสอบ` : "ยังไม่มีประวัติการทำแบบทดสอบ"}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {quizResults.map((r) => (
              <div
                key={r.courseId}
                className="rounded-lg bg-[#F5F6F8] px-3 py-2.5 flex items-center justify-between gap-3 flex-wrap"
              >
                <div className="text-[12.5px] text-ink">
                  <strong>{r.courseCode ? `${r.courseCode} — ${r.courseTitle}` : r.courseTitle}</strong>
                  <div className="text-[11px] text-muted mt-0.5">
                    ทำล่าสุดเมื่อ {new Date(r.attemptedAt).toLocaleString("th-TH")} · ทำไปแล้ว {r.attemptsCount} ครั้ง
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[12.5px] font-semibold text-ink">{r.score} / 100</span>
                  <Pill tone={r.passed ? "teal" : "red"}>{r.passed ? "ผ่าน" : "ไม่ผ่าน"}</Pill>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {certificates.length > 0 && (
        <div className="flex items-center justify-between gap-3 flex-wrap mb-3.5">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="🔍 ค้นหาชื่อวิชา หรือรหัสวิชา..."
            className="flex-1 min-w-[220px] text-[13px] border border-gray-300 rounded-lg px-3 py-2"
          />
          <div className="flex border border-gray-300 rounded-lg overflow-hidden">
            <button
              onClick={() => setViewMode("grid")}
              className={`px-3 py-1.5 text-[13px] transition-colors ${viewMode === "grid" ? "bg-ink text-white" : "bg-white text-gray-700 hover:bg-gray-50"}`}
            >
              ▦ กริด
            </button>
            <button
              onClick={() => setViewMode("list")}
              className={`px-3 py-1.5 text-[13px] transition-colors ${viewMode === "list" ? "bg-ink text-white" : "bg-white text-gray-700 hover:bg-gray-50"}`}
            >
              ☰ ลิสต์
            </button>
          </div>
        </div>
      )}

      {loadError ? (
        // Distinct from the real empty state below on purpose — an API
        // error (4xx/5xx/network) must never read as "this learner has zero
        // certificates" (see `load`'s catch block above).
        <div className="rounded-2xl border border-dashed border-red-300 bg-redbg text-center text-red text-[13px] py-16 px-6">
          <AlertTriangle size={28} className="mx-auto mb-3" />
          ไม่สามารถโหลดข้อมูลใบประกาศนียบัตรได้ กรุณาลองใหม่
          <div className="mt-3">
            <button
              onClick={() => load()}
              className="rounded-lg bg-ink text-white text-[13px] font-semibold px-4 py-2 transition-colors hover:bg-[#1c2d54]"
            >
              ลองใหม่
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white text-center text-muted text-[13px] py-16">
          <Award size={28} className="mx-auto mb-3 text-gray-300" />
          {certificates.length === 0 ? (
            <>
              {subjectName ? `${subjectName} ยังไม่มีใบประกาศนียบัตร` : "ยังไม่มีใบประกาศนียบัตร"} — ผู้เรียนต้องผ่านเงื่อนไขของรายวิชาให้ครบ (แบบทดสอบท้ายบท
              งานปฏิบัติภาคบังคับถ้ามี และการประเมินจากหัวหน้างานถ้ากำหนด) จึงจะได้รับใบประกาศนียบัตร
              <div className="mt-3">
                <Link href="/catalog" className="inline-flex items-center gap-1 text-[13px] font-semibold text-teal hover:underline">
                  เลือกรายวิชาที่จะเรียน <ArrowRight size={13} />
                </Link>
              </div>
            </>
          ) : (
            <>ไม่พบใบประกาศนียบัตรที่ตรงกับคำค้นหา</>
          )}
        </div>
      ) : (
        <div className={viewMode === "grid" ? "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" : "flex flex-col gap-4"}>
          {filtered.map((cert) => (
            <CertificateCard
              key={cert.certificateId}
              cert={cert}
              downloading={downloadingId === cert.certificateId}
              onDownload={openPdf}
            />
          ))}
        </div>
      )}

      <div className="rounded-2xl border border-dashed border-gray-300 text-center p-4 mt-4.5">
        <div className="text-[13px] text-muted mb-2">{subjectName ? `ดูรายวิชาของ ${subjectName} เพื่อวางแผนการเรียนต่อ` : "อยากได้ใบประกาศนียบัตรเพิ่ม? เลือกเรียนรายวิชาใหม่ได้เลย"}</div>
        <Link href="/catalog" className="inline-block rounded-xl bg-ink text-white text-[14.5px] font-semibold px-7 py-3 transition-colors hover:bg-[#1c2d54]">
          {subjectName ? "ดูรายวิชาของผู้ใช้นี้" : "ไปเลือกรายวิชา →"}
        </Link>
      </div>
    </div>
  );
}
