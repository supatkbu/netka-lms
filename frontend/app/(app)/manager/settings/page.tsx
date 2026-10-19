"use client";

import { Info } from "lucide-react";

// Disclosed placeholder — no manager-level settings (notification
// preferences, report schedules, delegate access, etc.) exist anywhere in
// this system yet. Shown honestly rather than wired to fake toggles.
export default function ManagerSettingsPage() {
  return (
    <div className="p-8 max-w-3xl mx-auto">
      <h1 className="font-bold text-2xl text-ink mb-1">ตั้งค่า</h1>
      <p className="text-[13px] text-muted mb-5">การตั้งค่าสำหรับหัวหน้างาน</p>

      <div className="rounded-2xl border border-gray-200 bg-white p-6 flex items-start gap-3">
        <Info size={18} className="text-muted shrink-0 mt-0.5" />
        <div>
          <div className="text-[13.5px] font-semibold text-ink mb-1">ยังไม่มีการตั้งค่าจริงในส่วนนี้</div>
          <p className="text-[12.5px] text-muted leading-relaxed">
            เช่น การตั้งค่าการแจ้งเตือน, กำหนดการส่งรายงานอัตโนมัติ, หรือการมอบสิทธิ์ให้ผู้ช่วยหัวหน้างาน (Delegate Access)
            ยังไม่มีระบบรองรับจริงในแอปนี้ หน้านี้แสดงไว้เพื่อให้ตรงกับโครงสร้างเมนูตามที่ออกแบบไว้
            แต่จะไม่แสดงตัวเลือกที่ยังทำงานไม่ได้จริง
          </p>
        </div>
      </div>
    </div>
  );
}
