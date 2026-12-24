"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { ExternalLink, Eye, ShieldCheck, User } from "lucide-react";
import { api, NotificationPreferences } from "@/lib/api";
import { EmployeeInfoCard } from "@/components/settings/EmployeeInfoCard";
import { AccountSecurityCard } from "@/components/settings/AccountSecurityCard";
import { NotificationSettingsCard } from "@/components/settings/NotificationSettingsCard";
import { ExternalLearningCard } from "@/components/settings/ExternalLearningCard";
import { useEffectiveUserId } from "@/lib/useEffectiveUserId";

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
  const [accountConsoleUrl, setAccountConsoleUrl] = useState<string | undefined>(
    KEYCLOAK_ISSUER && !KEYCLOAK_ISSUER.includes("localhost") ? `${KEYCLOAK_ISSUER}/account` : undefined,
  );
  useEffect(() => {
    fetch("/api/keycloak-account")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.accountConsoleUrl) setAccountConsoleUrl(d.accountConsoleUrl); })
      .catch(() => {});
  }, []);

  // Department/position/supervisor, external learning, and notification
  // preferences follow whichever user is being viewed right now (same
  // isPreviewing-aware userId as certificates/dashboard/catalog) — an admin
  // in "ดูแทน" mode must see and edit the impersonated employee's data here,
  // not their own. The identity block above and AccountSecurityCard below
  // deliberately stay on session?.user/session?.userId instead (see their
  // own comments) since those represent the real Keycloak login, which has
  // no equivalent for "log in as someone else".
  const { userId, isPreviewing, previewContext } = useEffectiveUserId();

  const [department, setDepartment] = useState<string | undefined>();
  const [position, setPosition] = useState<string | undefined>();
  const [supervisor, setSupervisor] = useState<string | undefined>();
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_PREFS);
  const [otpSetupEnabled, setOtpSetupEnabled] = useState(true);
  // undefined = still loading, null = server could not check: both keep the 2FA setup button hidden
  const [identityProviders, setIdentityProviders] = useState<string[] | null | undefined>(undefined);
  const [hasPassword, setHasPassword] = useState<boolean | null | undefined>(undefined);

  useEffect(() => {
    api.systemSettings.get().then((s) => setOtpSetupEnabled(s.otpSetupEnabled));
    api.systemSettings
      .myLogin()
      .then((r) => {
        setIdentityProviders(r.identityProviders);
        setHasPassword(r.hasPassword);
      })
      .catch(() => {
        setIdentityProviders(null);
        setHasPassword(null);
      });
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

      {/* Identity + Keycloak Account Console card below always represent the
          real logged-in admin (never the impersonated employee — Keycloak
          has no concept of "log in as someone else"), while the cards
          further down (department/position, external learning,
          notifications) follow whichever user is being previewed. Without
          this note, that split would silently contradict the sidebar/banner
          which both say the employee is the one being viewed. */}
      {isPreviewing && previewContext && (
        <div role="status" className="rounded-xl px-4 py-2.5 mb-4 bg-amberbg flex items-start gap-2" style={{ color: "rgb(var(--c-amberfg))" }}>
          <Eye size={15} aria-hidden="true" className="shrink-0 mt-0.5" />
          <span className="text-[12.5px]">
            ข้อมูลบัญชีและความปลอดภัยด้านล่างนี้เป็นของบัญชีแอดมิน &quot;{previewContext.viewerName}&quot; ของคุณเองเท่านั้น
            ไม่ใช่บัญชีของ &quot;{previewContext.subjectName}&quot; ที่กำลังดูแทนอยู่
          </span>
        </div>
      )}

      <div className="rounded-xl border border-gray-200 p-5 mb-6 flex items-center gap-4">
        <div className="rounded-full flex items-center justify-center shrink-0" style={{ width: 48, height: 48, background: "rgb(var(--c-primary))" }}>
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
            className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 bg-primary text-primary-fg text-[12.5px] font-semibold"
          >
            แก้ไขข้อมูลบัญชี <ExternalLink size={13} />
          </a>
        ) : (
          <div className="text-[12px] text-red">ไม่พบการตั้งค่า Keycloak — ติดต่อผู้ดูแลระบบ</div>
        )}
      </div>

      <div className="rounded-xl border border-gray-200 p-5 mb-6">
        <div className="text-[13px] font-semibold text-ink mb-1">สิทธิ PDPA ของฉัน</div>
        <p className="text-[12.5px] text-muted mb-4 leading-relaxed">
          ยื่นคำขอเข้าถึง/ลบ/แก้ไขข้อมูลส่วนบุคคลของคุณในระบบนี้ และดูสถานะคำขอที่ยื่นไว้ก่อนหน้า
        </p>
        <Link
          href="/settings/privacy"
          className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-4 py-2 text-[12.5px] font-semibold text-ink hover:bg-gray-50"
        >
          <ShieldCheck size={14} aria-hidden="true" /> จัดการสิทธิ PDPA
        </Link>
      </div>

      <EmployeeInfoCard department={department} position={position} supervisor={supervisor} />
      {userId && <ExternalLearningCard userId={userId} />}
      <AccountSecurityCard
        accountConsoleUrl={accountConsoleUrl}
        otpSetupEnabled={otpSetupEnabled}
        identityProviders={identityProviders}
        hasPassword={hasPassword}
      />
      <NotificationSettingsCard prefs={prefs} onChange={updatePrefs} />
    </div>
  );
}
