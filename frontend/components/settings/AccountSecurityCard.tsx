import { ExternalLink, ShieldOff } from "lucide-react";
import { signIn } from "next-auth/react";

export type AccountSecurityCardProps = {
  accountConsoleUrl?: string;
  // Admin toggle from /admin/settings (SystemSettings.otpSetupEnabled) —
  // hides only the setup entry point below when off. Doesn't touch
  // Keycloak at all, so it can't affect anyone who already configured
  // TOTP — see the comment on that entity field for why this is a
  // deliberately app-level-only gate, not org-wide enforcement/revocation.
  otpSetupEnabled: boolean;
  // Identity providers linked to this account (from /system-settings/my-login).
  // Logins through an IdP (Microsoft) skip Keycloak's OTP form entirely, so a
  // Keycloak TOTP would never be asked for — hide the setup button for them
  // and point them at Microsoft 365 MFA instead. undefined/null = not known
  // yet (still loading, or the Keycloak lookup failed): the setup button stays
  // hidden until it is known, so it never fails open for Microsoft-only users.
  identityProviders?: string[] | null;
  // Whether the account also has a Keycloak password. A Microsoft-linked
  // account with a password (e.g. after an admin reset) can sign in on the
  // username/password form, which skips Microsoft MFA, so it keeps the button.
  hasPassword?: boolean | null;
};

// No login-audit or 2FA logic lives in this app at all — identity and
// session security are entirely Keycloak's job (see settings/account/
// page.tsx's comment on why there's no parallel identity system here).
// Rather than fabricate lastLogin/device/IP/2FA data this app never
// tracks, this deep-links into Keycloak's own Account Console security
// pages, which already do all of this for real.
export function AccountSecurityCard({ accountConsoleUrl, otpSetupEnabled, identityProviders, hasPassword }: AccountSecurityCardProps) {
  const loginKnown = Array.isArray(identityProviders);
  const viaMicrosoft = loginKnown && identityProviders.includes("microsoft");
  const microsoftWithPassword = viaMicrosoft && hasPassword === true;
  const canSetup2FA = otpSetupEnabled && loginKnown && (!viaMicrosoft || microsoftWithPassword);
  // Lands the user directly on Keycloak's "Set up Authenticator Application"
  // screen instead of the general Signing-In tab (one fewer click) — this is
  // Keycloak's own "Application Initiated Action" mechanism (kc_action=
  // CONFIGURE_TOTP), which only works through a real OIDC auth request, so it
  // has to go through next-auth's signIn() (which sets the state/PKCE cookies
  // this app's callback route checks) rather than a plain <a href>. Since the
  // user already has an active Keycloak SSO session, this re-authenticates
  // silently (no login form) and comes straight back here afterward.
  const setup2FA = () => signIn("keycloak", { callbackUrl: "/settings/account" }, { kc_action: "CONFIGURE_TOTP" });

  return (
    <div className="rounded-xl border border-gray-200 p-5 mb-6">
      <div className="text-[13px] font-semibold text-ink mb-1">ความปลอดภัยของบัญชี</div>
      <p className="text-[12.5px] text-muted mb-4 leading-relaxed">
        การยืนยันตัวตนสองขั้นตอน (2FA), ประวัติการเข้าสู่ระบบ และอุปกรณ์ที่ใช้งานอยู่ จัดการผ่านระบบยืนยันตัวตนกลาง (Keycloak)
      </p>
      {viaMicrosoft && (
        <p className="text-[12.5px] text-gray-700 mb-3 leading-relaxed">
          บัญชีนี้เข้าสู่ระบบผ่าน Microsoft — การยืนยันตัวตนสองขั้นตอนใช้ MFA ของ Microsoft 365
          (Microsoft Authenticator) ตั้งค่าได้ที่{" "}
          <a href="https://mysignins.microsoft.com/security-info" target="_blank" rel="noopener noreferrer" className="underline font-semibold">
            mysignins.microsoft.com
          </a>
          {microsoftWithPassword && (
            <>
              {" "}บัญชีนี้มีรหัสผ่านของระบบด้วย ควรตั้งค่า 2FA ด้านล่างไว้สำหรับการเข้าสู่ระบบด้วยอีเมล/รหัสผ่าน
            </>
          )}
        </p>
      )}
      {accountConsoleUrl ? (
        <div className="flex flex-wrap gap-2">
          {canSetup2FA && (
            <button
              onClick={setup2FA}
              className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 bg-primary text-primary-fg text-[12.5px] font-semibold"
            >
              ตั้งค่า 2FA
            </button>
          )}
          <a
            href={`${accountConsoleUrl}/account-security/device-activity`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 border border-gray-300 text-gray-700 text-[12.5px] font-semibold"
          >
            ดูอุปกรณ์ที่เข้าสู่ระบบ <ExternalLink size={13} />
          </a>
          {/* Not gated by otpSetupEnabled: that flag only controls whether this app
              nudges users toward *setting up* TOTP. Someone who already configured
              it should always be able to turn it off, independent of the org's
              current setup-promotion setting — so this goes straight to Keycloak's
              own "Signing in" security tab, where removing the OTP credential is
              already a real, safe, self-service action (same reasoning as the
              device-activity link above: don't fabricate a parallel control here). */}
          <a
            href={`${accountConsoleUrl}/account-security/signing-in`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 border border-gray-300 text-gray-700 text-[12.5px] font-semibold"
          >
            <ShieldOff size={13} /> ยกเลิกการใช้ OTP
          </a>
        </div>
      ) : (
        <div className="text-[12px] text-red">ไม่พบการตั้งค่า Keycloak — ติดต่อผู้ดูแลระบบ</div>
      )}
    </div>
  );
}
