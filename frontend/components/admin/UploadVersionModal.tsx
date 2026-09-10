"use client";

import { useState } from "react";
import { X, UploadCloud } from "lucide-react";
import { api, ContentFile } from "@/lib/api";

// Suggests the next version number by bumping the trailing number segment
// (v1.0 -> v1.1, v2 -> v3) — just a starting point, the admin can still
// type any version number they want.
function suggestNextVersion(current: string): string {
  const m = current.match(/^(.*?)(\d+)$/);
  if (!m) return current ? `${current}.1` : "v1.1";
  const next = parseInt(m[2], 10) + 1;
  return `${m[1]}${next}`;
}

// Workflow 14 (การแก้ไข Version ของไฟล์), steps 1-5 & 7: pick the new file,
// set its version number, write a change summary, save it — creates a
// pending ContentFileVersion row for review. The file being replaced keeps
// serving as-is until the new version is reviewed and promoted (see
// FileVersionHistory).
export function UploadVersionModal({
  contentFile,
  onClose,
  onUploaded,
}: {
  contentFile: ContentFile;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [versionNumber, setVersionNumber] = useState(suggestNextVersion(contentFile.version));
  const [changeSummary, setChangeSummary] = useState("");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!file || !versionNumber.trim()) return;
    setUploading(true);
    setError(null);
    try {
      await api.content.uploadVersion(contentFile.contentFileId, file, versionNumber.trim(), changeSummary.trim() || undefined);
      onUploaded();
      onClose();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="rounded-xl bg-white p-5 w-[460px]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <div className="text-[13px] font-bold text-ink">อัปโหลดเวอร์ชันใหม่ — {contentFile.fileName}</div>
          <button onClick={onClose} aria-label="ปิดหน้าต่างอัปโหลดเวอร์ชันใหม่" className="text-muted"><X size={16} /></button>
        </div>

        <label className="text-[10.5px] text-muted block mb-1">ไฟล์เวอร์ชันใหม่ *</label>
        <label className="flex items-center gap-2 rounded-lg border border-dashed border-gray-300 px-3 py-2.5 text-[12.5px] text-muted mb-3 cursor-pointer hover:border-teal">
          <UploadCloud size={15} className="text-teal shrink-0" />
          <span className="truncate">{file ? file.name : "เลือกไฟล์..."}</span>
          <input type="file" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>

        <label className="text-[10.5px] text-muted block mb-1">Version Number *</label>
        <input
          value={versionNumber}
          onChange={(e) => setVersionNumber(e.target.value)}
          placeholder="เช่น v1.1"
          className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full mb-3"
        />

        <label className="text-[10.5px] text-muted block mb-1">Change Summary</label>
        <textarea
          value={changeSummary}
          onChange={(e) => setChangeSummary(e.target.value)}
          placeholder="สรุปสิ่งที่เปลี่ยนแปลงในเวอร์ชันนี้"
          className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full mb-3"
          rows={3}
        />

        {error && <div className="text-[11px] text-red mb-3">{error}</div>}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg px-3 py-1.5 border border-gray-200 text-xs font-semibold text-ink">ยกเลิก</button>
          <button
            onClick={submit}
            disabled={!file || !versionNumber.trim() || uploading}
            className="rounded-lg px-3 py-1.5 bg-teal text-white text-xs font-semibold disabled:opacity-50"
          >
            {uploading ? "กำลังบันทึก..." : "บันทึกและส่ง Review"}
          </button>
        </div>
      </div>
    </div>
  );
}
