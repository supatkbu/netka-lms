"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, Download, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { api, DEPARTMENTS, ImportJob } from "@/lib/api";

// นำเข้าพนักงานเป็นชุดจาก CSV — ปิด gap ที่เดิมมีแต่ import-employees.script.ts
// รันด้วยมือจาก command line เท่านั้น (คอลัมน์: username,first_name,last_name,
// email,org_unit_slug,position,role_level,department — department เพิ่มเข้ามา
// เพื่อปิด gap ที่แถวนำเข้าผ่าน CSV เคยไม่มี user_department เลย ดู
// backend/src/org-structure/bulk-import.module.ts BulkImportService.import())
export default function BulkImportPage() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lastJob, setLastJob] = useState<ImportJob | null>(null);
  const [history, setHistory] = useState<ImportJob[]>([]);
  const [templateError, setTemplateError] = useState<string | null>(null);

  const loadHistory = () => api.bulkImport.jobs().then(setHistory);
  useEffect(() => {
    loadHistory();
  }, []);

  const handleDownloadTemplate = async () => {
    setTemplateError(null);
    try {
      const blob = await api.bulkImport.downloadTemplate();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = "employees_template.csv";
      a.click();
      URL.revokeObjectURL(blobUrl);
    } catch (err: any) {
      setTemplateError(err.message);
    }
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const job = await api.bulkImport.upload(file);
      setLastJob(job);
      setFile(null);
      loadHistory();
    } catch (err: any) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <button onClick={() => router.push("/admin/users")} className="flex items-center gap-1 mb-5 text-[12.5px] text-muted">
        <ChevronLeft size={13} /> กลับไปจัดการผู้ใช้
      </button>

      <div className="text-xl font-bold text-ink mb-1">นำเข้าพนักงานเป็นชุด (CSV)</div>
      <div className="text-[12.5px] text-muted mb-4">
        คอลัมน์ที่ต้องมี: username, first_name, last_name, email, org_unit_slug, position, role_level, department
        (role_level ต้องเป็น employee/manager/executive/admin, department ต้องเป็นหนึ่งใน: {DEPARTMENTS.join(", ")})
      </div>

      <div className="mb-6">
        <button
          onClick={handleDownloadTemplate}
          className="flex items-center gap-1.5 rounded-lg px-4 py-2 border border-gray-200 text-[12.5px] font-semibold text-ink"
        >
          <Download size={14} /> ดาวน์โหลด Template CSV
        </button>
        <div className="text-[12px] text-muted mt-1.5">
          ไฟล์มีแถวตัวอย่างกรอกครบให้ดูรูปแบบ — ลบแถวตัวอย่างออกก่อนกรอกข้อมูลจริงแล้วอัปโหลด
        </div>
        {templateError && <div className="text-[12px] text-red mt-1">{templateError}</div>}
      </div>

      <div className="rounded-xl border border-gray-200 p-4 mb-6">
        <input type="file" accept=".csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-[12.5px]" />
        {uploadError && <div className="text-[12px] text-red mt-2">{uploadError}</div>}
        <button
          onClick={handleUpload}
          disabled={!file || uploading}
          className="mt-3 flex items-center gap-1.5 rounded-lg px-4 py-2 bg-primary text-primary-fg text-[12.5px] font-semibold disabled:opacity-50"
        >
          <Upload size={14} /> {uploading ? "กำลังนำเข้า..." : "นำเข้า"}
        </button>
      </div>

      {lastJob && (
        <div className="rounded-xl border border-gray-200 p-4 mb-6">
          <div className="text-[13px] font-semibold text-ink mb-2">
            ผลการนำเข้า: สำเร็จ {lastJob.successCount} / ทั้งหมด {lastJob.totalRows} แถว
          </div>
          <div className="text-[11.5px] text-muted mb-2">
            รหัสผ่านชั่วคราวด้านล่างแสดง "ครั้งเดียว" ในผลลัพธ์นี้เท่านั้น — ระบบไม่บันทึกไว้ที่ไหนอีก
            กรุณาคัดลอกไปแจ้งพนักงานก่อนออกจากหน้านี้
          </div>
          <div className="max-h-64 overflow-y-auto">
            {lastJob.results.map((r) => (
              <div key={r.row} className={`text-[12px] py-1 ${r.ok ? "text-teal" : "text-red"}`}>
                แถว {r.row} ({r.username}): {r.ok ? "สำเร็จ" : r.error}
                {r.ok && r.temporaryPassword && (
                  <span className="ml-2 font-mono text-ink bg-tealbg rounded px-1.5 py-0.5">{r.temporaryPassword}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="text-[13px] font-semibold text-ink mb-2">ประวัติการนำเข้า</div>
      {history.length === 0 && <div className="text-[12.5px] text-muted">ยังไม่มีประวัติการนำเข้า</div>}
      {history.map((job) => (
        <div key={job.jobId} className="rounded-xl border border-gray-200 p-3 mb-2 text-[12.5px] text-ink flex justify-between">
          <span>{job.fileName}</span>
          <span className="text-muted">
            {job.successCount}/{job.totalRows} สำเร็จ — {job.createdAt ? new Date(job.createdAt).toLocaleString("th-TH") : ""}
          </span>
        </div>
      ))}
    </div>
  );
}
