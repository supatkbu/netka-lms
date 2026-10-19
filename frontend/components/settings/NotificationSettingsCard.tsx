import type { NotificationPreferences } from "@/lib/api";

function ToggleSwitch({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`w-[38px] h-[22px] rounded-full relative transition-colors ${checked ? "bg-primary" : "bg-gray-300"}`}
    >
      <span
        className={`absolute top-[2px] w-[18px] h-[18px] rounded-full bg-white transition-all ${
          checked ? "left-[18px]" : "left-[2px]"
        }`}
      />
    </button>
  );
}

export type NotificationSettingsCardProps = {
  prefs: NotificationPreferences;
  onChange: (next: NotificationPreferences) => void;
};

// Only these two toggles are real — see backend's TOGGLEABLE_TYPES. A
// "certificate expiring" toggle and a language switch were both in the
// original mockup but neither has a backing implementation yet (no
// certificate_expiring notification type, and the app has no i18n at all),
// so surfacing them here would just be UI that silently does nothing.
export function NotificationSettingsCard({ prefs, onChange }: NotificationSettingsCardProps) {
  const rows: [keyof NotificationPreferences, string][] = [
    ["newCourseAssigned", "แจ้งเตือนคอร์สใหม่ที่ได้รับมอบหมาย"],
    ["discussionReply", "แจ้งเตือนเมื่อมีคนตอบกระทู้ของฉัน"],
  ];

  return (
    <div className="rounded-xl border border-gray-200 p-5 mb-6">
      <div className="text-[13px] font-semibold text-ink mb-3">การตั้งค่าการแจ้งเตือน</div>
      {rows.map(([key, label], i) => (
        <div
          key={key}
          className={`flex items-center justify-between py-2 text-[12.5px] ${
            i < rows.length - 1 ? "border-b border-gray-100" : ""
          }`}
        >
          <span>{label}</span>
          <ToggleSwitch checked={prefs[key]} onChange={(v) => onChange({ ...prefs, [key]: v })} />
        </div>
      ))}
    </div>
  );
}
