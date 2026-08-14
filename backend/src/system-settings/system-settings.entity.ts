import { Column, Entity, PrimaryColumn, UpdateDateColumn } from "typeorm";

// การตั้งค่าระบบระดับองค์กร (ตั้งค่าองค์กร/branding/ช่องทางแจ้งเตือนอัตโนมัติ)
// — singleton แถวเดียว (PK คงที่ "default") เพราะทั้งระบบนี้รองรับองค์กรเดียว
// (Netka เอง) ไม่ใช่ multi-tenant ปิด gap ที่เดิมไม่มีที่เก็บค่าพวกนี้เลย
// (แยกจาก executive_alert_settings ซึ่งเป็นการตั้งค่าแจ้งเตือน SLA ของกระดาน
// สนทนาโดยเฉพาะ ไม่ใช่ค่าระดับองค์กร)
@Entity("system_settings")
export class SystemSettings {
  @PrimaryColumn({ default: "default" })
  id: string;

  @Column({ default: "Netka Academy" })
  orgName: string;

  @Column({ nullable: true })
  orgLogoUrl?: string;

  @Column({ default: "#14213D" })
  primaryColor: string;

  // ช่องทางแจ้งเตือนอัตโนมัติที่เปิดใช้งาน — ตอนนี้ระบบมีแค่ in-app
  // notification จริง (email/LINE ยังไม่ได้ผูกกลไกส่งจริง) เก็บ flag ไว้
  // ล่วงหน้าให้ต่อยอดได้ ไม่ผูก logic การส่งจริงกับ flag เหล่านี้ตอนนี้
  @Column({ type: "jsonb", default: { inApp: true, email: false, line: false } })
  notificationChannelsEnabled: { inApp: boolean; email: boolean; line: boolean };

  // Gates the "ตั้งค่า 2FA" entry point on the account settings page
  // (components/settings/AccountSecurityCard.tsx) — the actual TOTP secret
  // generation/verification is still 100% Keycloak's, this flag only
  // controls whether this app OFFERS the setup flow. Turning it off does
  // NOT strip TOTP from users who already configured it (see the comment
  // on that decision in AccountSecurityCard.tsx) — a stricter org-wide
  // enforce/revoke would mean touching live Keycloak credentials, out of
  // scope for a simple app-level toggle.
  @Column({ default: true })
  otpSetupEnabled: boolean;

  @Column({ nullable: true })
  updatedBy?: string;

  @UpdateDateColumn()
  updatedAt: Date;
}
