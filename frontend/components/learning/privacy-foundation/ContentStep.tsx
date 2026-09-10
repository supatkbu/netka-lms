"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Download, ExternalLink, FileText } from "lucide-react";
import { api, ContentFile, DocumentReadProgress, Lesson } from "@/lib/api";

const PDF_MIME = "application/pdf";

// Concept cards + "extended learning" drawer, both built ONLY from real
// ContentFile rows attached to this Lesson (courseId 52's own uploaded
// Documents/Slides/Labs/links) — a Lesson with none of these simply
// renders nothing here (see the section guards below), never a placeholder
// card. Video is handled separately by VideoStep, so this deliberately
// excludes contentType "Video".
export function ContentStep({
  lesson,
  files,
  courseId,
  userId,
}: {
  lesson: Lesson;
  files: ContentFile[];
  courseId: string;
  userId?: string;
}) {
  const nonVideoFiles = files.filter((f) => f.contentType !== "Video");
  // "Concept cards": real Document/Slide/Article content meant to be read
  // in-place. "Extended learning": anything with an externalLink (a real
  // admin-entered link, e.g. a reference article) — a genuinely different
  // shape of real content, not a stub drawer.
  const conceptFiles = nonVideoFiles.filter((f) => !f.externalLink);
  const extendedLinks = nonVideoFiles.filter((f) => !!f.externalLink);

  const [openFileId, setOpenFileId] = useState<string | null>(null);
  const [extendedOpen, setExtendedOpen] = useState(false);

  if (nonVideoFiles.length === 0) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-gray-200 bg-gray-50 py-12 text-center">
        <p className="text-[13px] text-muted">บทเรียนนี้ยังไม่มีเอกสารเนื้อหาเพิ่มเติม</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {conceptFiles.map((file) => (
        <ConceptCard
          key={file.contentFileId}
          file={file}
          lesson={lesson}
          courseId={courseId}
          userId={userId}
          isOpen={openFileId === file.contentFileId}
          onToggle={() => setOpenFileId((cur) => (cur === file.contentFileId ? null : file.contentFileId))}
        />
      ))}

      {extendedLinks.length > 0 && (
        <div className="rounded-2xl border border-gray-200">
          <button
            type="button"
            onClick={() => setExtendedOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
          >
            <span className="text-[12.5px] font-bold text-ink">เรียนรู้เพิ่มเติม ({extendedLinks.length})</span>
            {extendedOpen ? <ChevronDown size={16} className="text-muted" /> : <ChevronRight size={16} className="text-muted" />}
          </button>
          {extendedOpen && (
            <div className="flex flex-col gap-1.5 border-t border-gray-100 px-4 py-3">
              {extendedLinks.map((f) => (
                <a
                  key={f.contentFileId}
                  href={f.externalLink}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 text-[12px] font-medium text-teal hover:underline"
                >
                  <ExternalLink size={13} className="shrink-0" />
                  {f.title || f.fileName}
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ConceptCard({
  file,
  lesson,
  courseId,
  userId,
  isOpen,
  onToggle,
}: {
  file: ContentFile;
  lesson: Lesson;
  courseId: string;
  userId?: string;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [readProgress, setReadProgress] = useState<DocumentReadProgress | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [acknowledging, setAcknowledging] = useState(false);

  const accumulatedRef = useRef(0);
  const lastBeaconAtRef = useRef(0);

  useEffect(() => {
    if (!userId) return;
    api.content.getReadProgress(file.contentFileId, userId, courseId).then(setReadProgress).catch(() => {});
    if (file.requireReadAcknowledgment) {
      api.content.getAcknowledgment(file.contentFileId).then((ack) => setAcknowledged(!!ack)).catch(() => {});
    }
  }, [file.contentFileId, file.requireReadAcknowledgment, userId, courseId]);

  const handleAcknowledge = async () => {
    setAcknowledging(true);
    try {
      await api.content.acknowledge(file.contentFileId);
      setAcknowledged(true);
    } finally {
      setAcknowledging(false);
    }
  };

  const flushRead = () => {
    const delta = accumulatedRef.current;
    accumulatedRef.current = 0;
    lastBeaconAtRef.current = Date.now();
    if (!userId || delta <= 0) return;
    api.content
      .recordReadProgress(file.contentFileId, userId, lesson.lessonId, courseId, delta)
      .then(setReadProgress)
      .catch(() => {});
  };

  useEffect(() => {
    if (!isOpen) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible" && document.hasFocus()) {
        accumulatedRef.current += 1;
      }
      if (Date.now() - lastBeaconAtRef.current >= 5000) flushRead();
    }, 1000);
    return () => {
      clearInterval(id);
      flushRead();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleToggle = async () => {
    if (isOpen) {
      flushRead();
      onToggle();
      return;
    }
    onToggle();
    if (file.externalLink || viewerUrl) return;
    setOpening(true);
    setError(null);
    try {
      const blob = await api.content.download(file.contentFileId);
      const url = URL.createObjectURL(blob);
      setViewerUrl(url);
      accumulatedRef.current = 0;
      lastBeaconAtRef.current = Date.now();
      if (userId) {
        api.content.recordDocumentOpen(file.contentFileId, userId, lesson.lessonId, courseId).catch(() => {});
      }
    } catch (err: any) {
      setError(err?.message || "เปิดเอกสารไม่สำเร็จ");
    } finally {
      setOpening(false);
    }
  };

  const completed = readProgress?.status === "completed";

  return (
    <div className="rounded-2xl border border-gray-200">
      <button type="button" onClick={handleToggle} className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left">
        <div className="flex min-w-0 items-center gap-2">
          <FileText size={16} className="shrink-0 text-teal" />
          <div className="min-w-0">
            <div className="truncate text-[12.5px] font-bold text-ink">{file.title || file.fileName}</div>
            {file.description && <div className="truncate text-[11.5px] text-muted">{file.description}</div>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {completed && <span className="text-[10.5px] font-semibold text-teal">อ่านแล้ว</span>}
          {isOpen ? <ChevronDown size={16} className="text-muted" /> : <ChevronRight size={16} className="text-muted" />}
        </div>
      </button>
      {isOpen && (
        <div className="border-t border-gray-100 px-4 py-3">
          {opening && <p className="text-[12px] text-muted">กำลังโหลดเอกสาร...</p>}
          {error && <p className="text-[12px] text-red-600">{error}</p>}
          {viewerUrl && file.mimeType === PDF_MIME && (
            <iframe src={viewerUrl} className="h-[420px] w-full rounded-lg border border-gray-100" title={file.title || file.fileName} />
          )}
          {viewerUrl && file.mimeType !== PDF_MIME && (
            <div className="flex flex-col items-start gap-2 rounded-lg border border-gray-100 bg-gray-50 p-4">
              <p className="text-[12px] text-muted">รูปแบบไฟล์นี้ยังไม่รองรับการแสดงผลในหน้าเว็บโดยตรง — ดาวน์โหลดเพื่อเปิดอ่านได้</p>
              <a
                href={viewerUrl}
                download={file.fileName}
                className="flex items-center gap-1.5 rounded-lg bg-teal px-3 py-1.5 text-[12px] font-semibold text-white"
              >
                <Download size={13} /> ดาวน์โหลด
              </a>
            </div>
          )}
          {file.requireReadAcknowledgment && (
            <div className="mt-3 flex items-center gap-2 border-t border-gray-100 pt-3">
              {acknowledged ? (
                <span className="text-[12px] font-semibold text-teal">ยืนยันแล้วว่าอ่านเอกสารนี้แล้ว</span>
              ) : (
                <button
                  type="button"
                  onClick={handleAcknowledge}
                  disabled={acknowledging}
                  className="rounded-lg bg-teal px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-60"
                >
                  {acknowledging ? "กำลังบันทึก..." : "ยืนยันว่าอ่านแล้ว"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
