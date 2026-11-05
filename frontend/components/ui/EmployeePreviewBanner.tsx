import { Eye, LogOut, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { EmployeeOption } from "@/lib/useEffectiveUserId";

export function EmployeePreviewBanner({
  employees,
  selected,
  onChange,
  previewContext,
  onExit,
}: {
  employees: EmployeeOption[];
  selected: string | null;
  onChange: (userId: string | null) => void;
  previewContext: { viewerName: string; subjectName: string; subjectRoleLabel: string };
  onExit?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const current = employees.find((employee) => employee.userId === selected);
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("th");
    return term
      ? employees.filter((employee) => `${employee.userDisplayName ?? ""} ${employee.position ?? ""}`.toLocaleLowerCase("th").includes(term))
      : employees;
  }, [employees, query]);

  if (employees.length === 0) {
    return <div role="status" className="rounded-xl px-4 py-2.5 mb-4 bg-amberbg text-[12.5px]" style={{ color: "rgb(var(--c-amberfg))" }}>ยังไม่มีพนักงานที่สามารถดูข้อมูลแทนได้</div>;
  }

  return (
    <div className="relative rounded-xl px-4 py-2.5 mb-4 bg-amberbg flex items-center gap-2 flex-wrap" style={{ color: "rgb(var(--c-amberfg))" }}>
      <Eye size={15} aria-hidden="true" />
      <span className="text-[12.5px] font-semibold">{previewContext.viewerName} กำลังดูแทน {previewContext.subjectName} · บทบาท{previewContext.subjectRoleLabel}</span>
      <button type="button" aria-label="เปลี่ยนพนักงานที่กำลังดูแทน" aria-expanded={open} aria-haspopup="listbox" onClick={() => setOpen((value) => !value)}
        className="rounded-lg border border-amber/30 bg-white px-2 py-1 text-[12.5px] font-semibold text-ink">
        เปลี่ยนพนักงาน
      </button>
      <button type="button" onClick={onExit} className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold" aria-label="ออกจากโหมดดูแทน">
        <LogOut size={14} aria-hidden="true" /> ออกจากโหมดดูแทน
      </button>
      {open && (
        <div className="absolute z-30 left-4 top-full mt-1 w-[min(28rem,calc(100vw-3rem))] rounded-xl border border-gray-200 bg-white p-2 shadow-xl">
          <label className="flex items-center gap-2 rounded-lg border border-gray-200 px-2">
            <Search size={14} aria-hidden="true" />
            <span className="sr-only">ค้นหาพนักงาน</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} className="w-full py-2 text-sm outline-none" placeholder="ค้นหาชื่อหรือตำแหน่ง" />
          </label>
          <div role="listbox" aria-label="รายชื่อพนักงาน" className="mt-2 max-h-64 overflow-y-auto">
            {filtered.map((employee) => (
              <button key={employee.userId} type="button" role="option" aria-selected={employee.userId === selected}
                onClick={() => { onChange(employee.userId); setOpen(false); setQuery(""); }}
                className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-gray-50">
                <span className="font-semibold">{employee.userDisplayName ?? employee.userId}</span>
                {employee.position && <span className="ml-2 text-muted">{employee.position}</span>}
              </button>
            ))}
            {filtered.length === 0 && <div className="p-3 text-sm text-muted">ไม่พบพนักงาน</div>}
          </div>
        </div>
      )}
    </div>
  );
}
