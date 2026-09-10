"use client";

import { useEffect, useState } from "react";
import { X, CheckCircle2 } from "lucide-react";
import { api, ContentFile, ContentFileVersion, ReviewStatus, REVIEW_STATUS_META } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";

const STATUS_OPTIONS: ReviewStatus[] = ["pending", "passed", "needs_minor_fix", "needs_fix", "rejected"];

function formatDateTime(iso?: string): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("th-TH", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function formatBytes(n?: number): string {
  if (!n) return "-";
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

// Workflow 14, steps 6, 8 & 9: full File History for one content item —
// every version ever uploaded, its review status, and (once passed) the
// action to make it the Current Version.
export function FileVersionHistory({
  contentFile,
  onClose,
  onChanged,
}: {
  contentFile: ContentFile;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [versions, setVersions] = useState<ContentFileVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyVersionId, setBusyVersionId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { reviewStatus: ReviewStatus; reviewComment: string }>>({});

  const load = () => {
    setLoading(true);
    api.content
      .listVersions(contentFile.contentFileId)
      .then((vs) => {
        setVersions(vs);
        setDrafts(
          Object.fromEntries(vs.map((v) => [v.versionId, { reviewStatus: v.reviewStatus, reviewComment: v.reviewComment ?? "" }]))
        );
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, [contentFile.contentFileId]);

  const saveReview = async (versionId: string) => {
    const draft = drafts[versionId];
    if (!draft) return;
    setBusyVersionId(versionId);
    try {
      await api.content.reviewVersion(versionId, draft.reviewStatus, draft.reviewComment.trim() || undefined);
      load();
    } finally {
      setBusyVersionId(null);
    }
  };

  const promote = async (versionId: string) => {
    setBusyVersionId(versionId);
    try {
      await api.content.promoteVersion(versionId);
      load();
      onChanged();
    } finally {
      setBusyVersionId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="rounded-xl bg-white p-5 w-[640px] max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <div className="text-[13px] font-bold text-ink">File History — {contentFile.fileName}</div>
          <button onClick={onClose} aria-label="ปิดประวัติเวอร์ชัน" className="text-muted"><X size={16} /></button>
        </div>

        {loading && <div className="text-[12px] text-muted">กำลังโหลด...</div>}

        {!loading && (
          <div className="flex flex-col gap-3">
            {versions.map((v) => {
              const draft = drafts[v.versionId] ?? { reviewStatus: v.reviewStatus, reviewComment: v.reviewComment ?? "" };
              const busy = busyVersionId === v.versionId;
              return (
                <div key={v.versionId} className="rounded-lg border border-gray-200 p-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-bold text-ink">{v.versionNumber}</span>
                      {v.isCurrent && (
                        <Pill tone="teal">
                          <span className="flex items-center gap-1"><CheckCircle2 size={11} /> Current Version</span>
                        </Pill>
                      )}
                      <Pill tone={REVIEW_STATUS_META[v.reviewStatus].tone}>{REVIEW_STATUS_META[v.reviewStatus].label}</Pill>
                    </div>
                    <div className="text-[10.5px] text-muted">{formatBytes(v.fileSizeBytes)}</div>
                  </div>

                  <div className="text-[11px] text-muted mb-1">
                    อัปโหลดโดย {v.uploadedBy ?? "-"} · {formatDateTime(v.createdAt)}
                  </div>
                  {v.changeSummary && <div className="text-[12px] text-ink mb-2">{v.changeSummary}</div>}
                  {v.reviewedBy && (
                    <div className="text-[11px] text-muted mb-2">
                      ตรวจสอบโดย {v.reviewedBy} · {formatDateTime(v.reviewedAt)}
                    </div>
                  )}

                  {!v.isCurrent && (
                    <div className="flex items-end gap-2 mt-2 pt-2 border-t border-gray-100">
                      <div>
                        <label className="text-[10px] text-muted block mb-1">สถานะ Review</label>
                        <select
                          value={draft.reviewStatus}
                          disabled={busy}
                          onChange={(e) =>
                            setDrafts((d) => ({ ...d, [v.versionId]: { ...draft, reviewStatus: e.target.value as ReviewStatus } }))
                          }
                          className="rounded border border-gray-200 px-1.5 py-1 text-[11px] disabled:opacity-50"
                        >
                          {STATUS_OPTIONS.map((s) => (
                            <option key={s} value={s}>{REVIEW_STATUS_META[s].label}</option>
                          ))}
                        </select>
                      </div>
                      <input
                        value={draft.reviewComment}
                        disabled={busy}
                        onChange={(e) => setDrafts((d) => ({ ...d, [v.versionId]: { ...draft, reviewComment: e.target.value } }))}
                        placeholder="ความเห็นผู้ตรวจสอบ"
                        className="flex-1 rounded border border-gray-200 px-2 py-1 text-[11px] disabled:opacity-50"
                      />
                      <button
                        onClick={() => saveReview(v.versionId)}
                        disabled={busy}
                        className="rounded px-2.5 py-1 border border-gray-200 text-[11px] font-semibold text-ink disabled:opacity-50 shrink-0"
                      >
                        บันทึก
                      </button>
                      <button
                        onClick={() => promote(v.versionId)}
                        disabled={busy || v.reviewStatus !== "passed"}
                        title={v.reviewStatus !== "passed" ? "ต้องอนุมัติ (ผ่านการตรวจสอบ) ก่อน" : undefined}
                        className="rounded px-2.5 py-1 bg-teal text-white text-[11px] font-semibold disabled:opacity-50 shrink-0"
                      >
                        กำหนดเป็น Current
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
