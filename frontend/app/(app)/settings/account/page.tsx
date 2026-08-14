"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { ExternalLink, User } from "lucide-react";
import { api, NotificationPreferences } from "@/lib/api";
import { EmployeeInfoCard } from "@/components/settings/EmployeeInfoCard";
import { AccountSecurityCard } from "@/components/settings/AccountSecurityCard";
import { NotificationSettingsCard } from "@/components/settings/NotificationSettingsCard";
import { ExternalLearningCard } from "@/components/settings/ExternalLearningCard";

// โปรไฟล์/ตั้งค่าบัญชีของพนักงาน — ปิด gap ที่เดิมไม่มีหน้าให้แก้ไขข้อมูล
// ส่วนตัว/รหัสผ่านเลย ไม่สร้างฟอร์มแก้ไขซ้ำกับของ Keycloak เอง เพราะระบบนี้
// ไม่มี local users table (ชื่อ/email/รหัสผ่านตัวจริงอยู่ที่ Keycloak ทั้งหมด
// อยู่แล้ว — ดู keycloak-admin.client.ts) จึงลิงก์ตรงไปหน้า Account Console
// ของ Keycloak เอง (รองรับแก้ชื่อ/email/รหัสผ่านให้ในตัวอยู่แล้ว) แทนที่จะ
// สร้างระบบคู่ขนานที่ต้อง sync กับ Keycloak เอง
const KEYCLOAK_ISSUER = process.env.NEXT_PUBLIC_KEYCLOAK_ISSUER;

const DEFAULT_PREFS: NotificationPreferences = { newCourseAssigned: true, discussionReply: true };

export default function AccountSettingsPage() {
  const { data: session } = useSession();
  const userId = session?.userId;
  const accountConsoleUrl = KEYCLOAK_ISSUER ? `${KEYCLOAK_ISSUER}/account` : undefined;

  const [department, setDepartment] = useState<string | undefined>();
  const [position, setPosition] = useState<string | undefined>();
  const [supervisor, setSupervisor] = useState<string | undefined>();
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_PREFS);
  const [otpSetupEnabled, setOtpSetupEnabled] = useState(true);

  useEffect(() => {
    api.systemSettings.get().then((s) => setOtpSetupEnabled(s.otpSetupEnabled));
  }, []);

  useEffect(() => {
    if (!userId) return;
    api.admin.getUserDepartment(userId).then((d) => {
      setDepartment(d?.department);
      setPosition(d?.position);
    });
    api.profile.getSummary(userId).then((p) => setSupervisor(p.teamInfo?.managerDisplayName));
    api.notifications.getPreferences(userId).then(setPrefs);
  }, [userId]);

  const updatePrefs = (next: NotificationPreferences) => {
    setPrefs(next); // optimistic — matches the toggle's own instant-feedback convention elsewhere in the app
    if (userId) api.notifications.updatePreferences(userId, next).catch(() => setPrefs(prefs));
  };

  return (
    <div className="p-8 max-w-2xl mx-auto">
      <div className="text-xl font-bold text-ink mb-1">โปรไฟล์ / ตั้งค่าบัญชี</div>
      <div className="text-[12.5px] text-muted mb-6">ข้อมูลบัญชีของคุณในระบบ</div>

      <div className="rounded-xl border border-gray-200 p-5 mb-6 flex items-center gap-4">
        <div className="rounded-full flex items-center justify-center shrink-0" style={{ width: 48, height: 48, background: "#14213D" }}>
          <User size={22} className="text-white" />
        </div>
        <div>
          <div className="text-[14px] font-semibold text-ink">{session?.user?.name ?? "-"}</div>
          <div className="text-[12.5px] text-muted">{session?.user?.email ?? "-"}</div>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 p-5 mb-6">
        <div className="text-[13px] font-semibold text-ink mb-1">แก้ไขข้อมูลส่วนตัว / เปลี่ยนรหัสผ่าน</div>
        <p className="text-[12.5px] text-muted mb-4 leading-relaxed">
          ชื่อ, อีเมล, และรหัสผ่านของคุณจัดการผ่านระบบยืนยันตัวตนกลาง (Keycloak) — กดปุ่มด้านล่างเพื่อไปแก้ไขได้โดยตรง
          อย่างปลอดภัย
        </p>
        {accountConsoleUrl ? (
          <a
            href={accountConsoleUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 bg-amber text-white text-[12.5px] font-semibold"
          >
            แก้ไขข้อมูลบัญชี <ExternalLink size={13} />
          </a>
        ) : (
          <div className="text-[12px] text-red">ไม่พบการตั้งค่า Keycloak — ติดต่อผู้ดูแลระบบ</div>
        )}
      </div>

      <EmployeeInfoCard department={department} position={position} supervisor={supervisor} />
      {userId && <ExternalLearningCard userId={userId} />}
      <AccountSecurityCard accountConsoleUrl={accountConsoleUrl} otpSetupEnabled={otpSetupEnabled} />
      <NotificationSettingsCard prefs={prefs} onChange={updatePrefs} />
    </div>
  );
}
