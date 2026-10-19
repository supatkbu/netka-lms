"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Info, Save } from "lucide-react";
import { api, SystemSettings } from "@/lib/api";

// การตั้งค่าองค์กร/branding/ช่องทางแจ้งเตือนอัตโนมัติ — เดิม route นี้เป็นแค่
// redirect ไป discussion-moderation (หน้าเก่าเล็กเกินไปสำหรับเมนูหลักของ
// ตัวเอง) ตอนนี้มีเนื้อหาจริงพอจะเป็นหน้าเมนูหลักแล้ว จึงยกเลิก redirect นั้น
// การตั้งค่าแจ้งเตือน SLA ของกระดานสนทนายังคงอยู่ที่ discussion-moderation
// เหมือนเดิม (คนละเรื่องกับการตั้งค่าองค์กร) มีลิงก์ไปให้ด้านล่าง
export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const [orgName, setOrgName] = useState("");
  const [orgLogoUrl, setOrgLogoUrl] = useState("");
  const [primaryColor, setPrimaryColor] = useState("rgb(var(--c-ink))");
  const [notifyInApp, setNotifyInApp] = useState(true);
  const [notifyEmail, setNotifyEmail] = useState(false);
  const [notifyLine, setNotifyLine] = useState(false);
  const [otpSetupEnabled, setOtpSetupEnabled] = useState(true);

  useEffect(() => {
    api.systemSettings.get().then((s) => {
      setSettings(s);
      setOrgName(s.orgName);
      setOrgLogoUrl(s.orgLogoUrl ?? "");
      setPrimaryColor(s.primaryColor);
      setNotifyInApp(s.notificationChannelsEnabled.inApp);
      setNotifyEmail(s.notificationChannelsEnabled.email);
      setNotifyLine(s.notificationChannelsEnabled.line);
      setOtpSetupEnabled(s.otpSetupEnabled);
      setLoading(false);
    });
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    try {
      const updated = await api.systemSettings.update({
        orgName,
        orgLogoUrl: orgLogoUrl || undefined,
        primaryColor,
        notifyInApp,
        notifyEmail,
        notifyLine,
        otpSetupEnabled,
      });
      setSettings(updated);
      setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;

  return (
    <div className="p-8 max-w-2xl mx-auto">
      <div className="text-xl font-bold text-ink mb-1">ตั้งค่าระบบ</div>
      <div className="text-[12.5px] text-muted mb-6">การตั้งค่าองค์กร, branding, และช่องทางแจ้งเตือนอัตโนมัติ</div>

      <div className="rounded-xl border border-gray-200 p-5 mb-6">
        <div className="text-[13px] font-semibold text-ink mb-3">ตั้งค่าองค์กร / Branding</div>

        <label className="text-[12px] text-muted block mb-1">ชื่อองค์กร</label>
        <input
          value={orgName}
          onChange={(e) => setOrgName(e.target.value)}
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] mb-3"
        />

        <label className="text-[12px] text-muted block mb-1">URL โลโก้</label>
        <input
          value={orgLogoUrl}
          onChange={(e) => setOrgLogoUrl(e.target.value)}
          placeholder="https://..."
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] mb-3"
        />

        <label className="text-[12px] text-muted block mb-1">สีหลัก (Primary Color)</label>
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={primaryColor}
            onChange={(e) => setPrimaryColor(e.target.value)}
            className="rounded-lg border border-gray-200"
            style={{ width: 40, height: 34 }}
          />
          <input
            value={primaryColor}
            onChange={(e) => setPrimaryColor(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
            style={{ width: 120 }}
          />
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 p-5 mb-6">
        <div className="text-[13px] font-semibold text-ink mb-1">ช่องทางแจ้งเตือนอัตโนมัติ</div>
        <div className="flex items-start gap-2 rounded-lg bg-gray-50 px-3 py-2 mb-3">
          <Info size={14} className="text-muted mt-0.5 shrink-0" />
          <p className="text-[11.5px] text-muted leading-relaxed">
            ขณะนี้ระบบส่งการแจ้งเตือนผ่านไอคอนกระดิ่งในระบบเท่านั้น การส่งทางอีเมลและ LINE ยังไม่เปิดใช้งาน
          </p>
        </div>
        {[
          { key: "inApp", label: "In-app (กระดิ่งแจ้งเตือน)", value: notifyInApp, set: setNotifyInApp, wired: true },
          { key: "email", label: "Email", value: notifyEmail, set: setNotifyEmail, wired: false },
          { key: "line", label: "LINE", value: notifyLine, set: setNotifyLine, wired: false },
        ].map((row) => (
          <label key={row.key} className="flex items-center justify-between py-1.5">
            <span className="text-[12.5px] text-ink">
              {row.label} {!row.wired && <span className="text-[10.5px] text-muted">(ยังไม่ส่งจริง)</span>}
            </span>
            <input type="checkbox" checked={row.value} onChange={(e) => row.set(e.target.checked)} />
          </label>
        ))}
      </div>

      <div className="rounded-xl border border-gray-200 p-5 mb-6">
        <div className="text-[13px] font-semibold text-ink mb-1">ความปลอดภัย</div>
        <label className="flex items-center justify-between py-1.5">
          <span className="text-[12.5px] text-ink">
            เปิดให้พนักงานตั้งค่า 2FA (OTP) ได้เอง
            <span className="block text-[10.5px] text-muted mt-0.5">
              ปิดแล้วจะซ่อนเฉพาะปุ่ม "ตั้งค่า 2FA" ในหน้าโปรไฟล์ ไม่มีผลย้อนหลังกับคนที่ตั้งค่าไว้แล้ว และคนที่ตั้งไว้แล้วยังกด "ยกเลิกการใช้ OTP" ได้เองเสมอ
            </span>
          </span>
          <input
            type="checkbox"
            checked={otpSetupEnabled}
            onChange={(e) => setOtpSetupEnabled(e.target.checked)}
            className="shrink-0 ml-3"
          />
        </label>
      </div>

      {saved && <div className="text-[12px] text-teal mb-2">บันทึกแล้ว</div>}
      <button
        onClick={handleSave}
        disabled={saving}
        className="flex items-center gap-1.5 rounded-lg px-4 py-2 bg-primary text-primary-fg text-[12.5px] font-semibold disabled:opacity-50"
      >
        <Save size={13} /> {saving ? "กำลังบันทึก..." : "บันทึกการตั้งค่า"}
      </button>

      <div className="mt-6 text-[12px] text-muted">
        ตั้งค่าแจ้งเตือน SLA ของกระดานสนทนา (คนละส่วนกับด้านบน) อยู่ที่{" "}
        <Link href="/admin/discussion-moderation#alert-settings" className="text-ink underline font-semibold">
          จัดการกระดานสนทนา
        </Link>
      </div>
    </div>
  );
}
