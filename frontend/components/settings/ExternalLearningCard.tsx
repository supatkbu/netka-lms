"use client";

import { useEffect, useRef, useState } from "react";
import { GraduationCap, Paperclip, Pencil, Trash2, Upload } from "lucide-react";
import { api, ExternalLearningRecord } from "@/lib/api";
import { ThaiDateInput } from "@/components/ui/ThaiDateInput";

type FormState = {
  institution: string;
  subject: string;
  startDate: string;
  endDate: string;
  notes: string;
};

const EMPTY_FORM: FormState = { institution: "", subject: "", startDate: "", endDate: "", notes: "" };

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });
}

// การเรียนรู้จากภายนอกบริษัท — พนักงานกรอกเอง (สถาบัน/วิชา/ช่วงเวลาที่เรียน)
// พร้อมแนบไฟล์ใบประกาศได้ถ้ามี ปิด gap ที่ระบบไม่เคยมีที่ให้บันทึกการเรียนรู้
// จากภายนอกบริษัทเลย (มีแต่ certificates ที่ระบบออกให้เองจากการสอบผ่านในระบบ)
export function ExternalLearningCard({ userId }: { userId: string }) {
  const [records, setRecords] = useState<ExternalLearningRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [certificateFile, setCertificateFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    api.profile
      .listExternalLearning(userId)
      .then(setRecords)
      .finally(() => setLoading(false));
  };
  useEffect(load, [userId]);

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setCertificateFile(null);
    setEditingId(null);
    setShowForm(false);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const startEdit = (r: ExternalLearningRecord) => {
    setForm({ institution: r.institution, subject: r.subject, startDate: r.startDate.slice(0, 10), endDate: r.endDate?.slice(0, 10) ?? "", notes: r.notes ?? "" });
    setCertificateFile(null);
    setEditingId(r.recordId);
    setShowForm(true);
    setError(null);
  };

  const save = async () => {
    if (!form.institution.trim() || !form.subject.trim() || !form.startDate) {
      setError("กรุณากรอกสถาบัน วิชาที่เรียน และวันที่เริ่มเรียนให้ครบ");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        institution: form.institution.trim(),
        subject: form.subject.trim(),
        startDate: form.startDate,
        endDate: form.endDate || undefined,
        notes: form.notes.trim() || undefined,
      };
      const saved = editingId
        ? await api.profile.updateExternalLearning(editingId, payload)
        : await api.profile.createExternalLearning({ userId, ...payload });

      if (certificateFile) {
        const fd = new FormData();
        fd.append("file", certificateFile);
        await api.profile.uploadExternalLearningCertificate(saved.recordId, fd);
      }
      resetForm();
      load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (recordId: string) => {
    if (!window.confirm("ลบข้อมูลการเรียนนี้?")) return;
    setDeletingId(recordId);
    try {
      await api.profile.deleteExternalLearning(recordId);
      setRecords((cur) => cur.filter((r) => r.recordId !== recordId));
    } finally {
      setDeletingId(null);
    }
  };

  const uploadCertificateFor = async (recordId: string, file: File) => {
    setUploadingId(recordId);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const updated = await api.profile.uploadExternalLearningCertificate(recordId, fd);
      setRecords((cur) => cur.map((r) => (r.recordId === recordId ? updated : r)));
    } finally {
      setUploadingId(null);
    }
  };

  const viewCertificate = async (recordId: string) => {
    const blob = await api.profile.downloadExternalLearningCertificate(recordId);
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <div className="rounded-xl border border-gray-200 p-5 mb-6">
      <div className="flex items-center justify-between mb-1">
        <div className="text-[13px] font-semibold text-ink">การเรียนรู้จากภายนอกบริษัท</div>
        {!showForm && (
          <button onClick={() => setShowForm(true)} className="text-[12px] font-semibold text-teal">
            + เพิ่มข้อมูลการเรียน
          </button>
        )}
      </div>
      <p className="text-[12px] text-muted mb-3.5">
        บันทึกหลักสูตร/การอบรมที่คุณไปเรียนมาจากภายนอกบริษัท พร้อมแนบไฟล์ใบประกาศได้ถ้ามี
      </p>

      {showForm && (
        <div className="rounded-lg border border-gray-200 p-4 mb-4 bg-gray-50">
          <div className="grid grid-cols-2 gap-2.5 mb-2.5">
            <div>
              <label className="text-[11.5px] font-semibold text-ink block mb-1">สถาบัน *</label>
              <input
                value={form.institution}
                onChange={(e) => setForm((f) => ({ ...f, institution: e.target.value }))}
                placeholder="เช่น จุฬาลงกรณ์มหาวิทยาลัย"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
              />
            </div>
            <div>
              <label className="text-[11.5px] font-semibold text-ink block mb-1">วิชาที่เรียน *</label>
              <input
                value={form.subject}
                onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                placeholder="เช่น Data Analytics"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5 mb-2.5">
            <div>
              <label className="text-[11.5px] font-semibold text-ink block mb-1">วันที่เริ่มเรียน *</label>
              <ThaiDateInput
                value={form.startDate}
                onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
              />
            </div>
            <div>
              <label className="text-[11.5px] font-semibold text-ink block mb-1">วันที่เรียนจบ (ถ้ามี)</label>
              <ThaiDateInput
                value={form.endDate}
                onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
              />
            </div>
          </div>
          <div className="mb-2.5">
            <label className="text-[11.5px] font-semibold text-ink block mb-1">หมายเหตุ (ถ้ามี)</label>
            <textarea
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              rows={2}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
            />
          </div>
          <div className="mb-3">
            <label className="text-[11.5px] font-semibold text-ink block mb-1">ไฟล์ใบประกาศ (ถ้ามี)</label>
            <input
              ref={fileInputRef}
              type="file"
              onChange={(e) => setCertificateFile(e.target.files?.[0] ?? null)}
              className="text-[12px]"
            />
          </div>
          {error && <div className="text-[12px] text-red mb-2.5">{error}</div>}
          <div className="flex gap-2">
            <button
              onClick={save}
              disabled={saving}
              className="rounded-lg px-4 py-2 bg-primary text-primary-fg text-[12.5px] font-semibold disabled:opacity-50"
            >
              {saving ? "กำลังบันทึก..." : editingId ? "บันทึกการแก้ไข" : "บันทึก"}
            </button>
            <button onClick={resetForm} className="rounded-lg px-4 py-2 border border-gray-300 text-[12.5px] font-semibold text-gray-700">
              ยกเลิก
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="text-[12.5px] text-muted py-3">กำลังโหลด...</div>
      ) : records.length === 0 ? (
        !showForm && (
          <div className="flex flex-col items-center text-center py-6 text-muted">
            <GraduationCap size={22} className="mb-2 text-gray-500" />
            <div className="text-[12.5px]">ยังไม่มีข้อมูลการเรียนรู้จากภายนอกบริษัท</div>
          </div>
        )
      ) : (
        <div className="flex flex-col gap-2.5">
          {records.map((r) => (
            <div key={r.recordId} className="rounded-lg border border-gray-200 p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-ink">{r.subject}</div>
                  <div className="text-[11.5px] text-muted mt-0.5">{r.institution}</div>
                  <div className="text-[11px] text-muted mt-1">
                    {formatDate(r.startDate)}
                    {r.endDate ? ` – ${formatDate(r.endDate)}` : ""}
                  </div>
                  {r.notes && <div className="text-[11.5px] text-ink mt-1.5">{r.notes}</div>}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button onClick={() => startEdit(r)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500" aria-label="แก้ไข">
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={() => remove(r.recordId)}
                    disabled={deletingId === r.recordId}
                    className="p-1.5 rounded-lg hover:bg-gray-100 text-red disabled:opacity-50"
                    aria-label="ลบ"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              <div className="mt-2.5 pt-2.5 border-t border-gray-100">
                {r.certificateFileName ? (
                  <button onClick={() => viewCertificate(r.recordId)} className="flex items-center gap-1.5 text-[11.5px] font-semibold text-teal">
                    <Paperclip size={12} /> {r.certificateFileName}
                  </button>
                ) : (
                  <label className="flex items-center gap-1.5 text-[11.5px] font-semibold text-gray-500 cursor-pointer w-fit">
                    <Upload size={12} /> {uploadingId === r.recordId ? "กำลังอัปโหลด..." : "แนบไฟล์ใบประกาศ"}
                    <input
                      type="file"
                      className="hidden"
                      disabled={uploadingId === r.recordId}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) uploadCertificateFor(r.recordId, file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
