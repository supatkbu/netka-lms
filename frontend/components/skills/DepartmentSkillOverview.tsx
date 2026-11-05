"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { api, DEPARTMENTS, DepartmentSkillOverview as Overview } from "@/lib/api";
import { LAYER_LABEL, levelText } from "./levels";

// หัวหน้าแผนก/ผู้บริหาร/แอดมิน: ความพร้อมของแผนกต่อทักษะ (จำนวนคน ไม่เปิดรายบุคคล)
// และ "ทักษะเสี่ยง" — มีคนถึง L3 ไม่เกิน 1 คน
export function DepartmentSkillOverview({ departments = DEPARTMENTS as string[] }: { departments?: string[] }) {
  const [department, setDepartment] = useState(departments[0] ?? "");
  // The initial department is just the first in the list, which can be empty
  // (e.g. Marketing). Until the user picks one, skip forward to the first
  // department that has employees; if none do, fall back to the first.
  const userPicked = useRef(false);
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!department) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.skillWorkspace
      .departmentOverview(department)
      .then((d) => {
        if (cancelled) return;
        if (!userPicked.current && d.memberCount === 0) {
          const i = departments.indexOf(department);
          userPicked.current = i >= departments.length - 1; // end of the list: settle on the first below
          setDepartment(i >= departments.length - 1 ? departments[0] : departments[i + 1]);
          return;
        }
        setData(d);
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // Re-fetch only when the picked department changes; `departments` is read as a one-off for the auto-advance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [department]);

  const risky = data?.skills.filter((s) => s.atRisk) ?? [];

  return (
    <div className="sw-card flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="dept-overview-select" className="text-[12.5px] font-bold text-ink">
          ภาพรวมทักษะแผนก
        </label>
        <select
          id="dept-overview-select"
          value={department}
          onChange={(e) => {
            userPicked.current = true;
            setDepartment(e.target.value);
          }}
          className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-[12px]"
        >
          {departments.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>

      {loading && <div className="text-[12px] text-muted">กำลังโหลด...</div>}
      {error && <div className="text-[12px] text-red">โหลดไม่สำเร็จ: {error}</div>}

      {data && !loading && !data.policyApproved && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-900">
          แผนก {data.department} ยังไม่มีนโยบายทักษะที่อนุมัติ · พนักงานที่ตั้งแผนกนี้แล้ว {data.memberCount} คน
        </div>
      )}

      {data && !loading && data.policyApproved && (
        <>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted">
            <span>พนักงานในระบบ <b className="text-ink">{data.memberCount}</b> คน</span>
            <span>หัวหน้าประเมินแล้ว <b className="text-ink">{data.assessedCount}</b> คน</span>
            <span>ทักษะเสี่ยง <b className={risky.length ? "text-red" : "text-ink"}>{risky.length}</b> ทักษะ</span>
          </div>
          {data.memberCount === 0 ? (
            <div className="text-[12px] text-muted">ยังไม่มีพนักงานที่ตั้งแผนก {data.department} ในระบบ</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-left text-muted border-b border-gray-200">
                    <th className="py-1.5 pr-2 font-semibold">ทักษะ</th>
                    <th className="py-1.5 pr-2 font-semibold">เป้า</th>
                    <th className="py-1.5 pr-2 font-semibold text-right">ถึงเป้า</th>
                    <th className="py-1.5 pr-2 font-semibold text-right">ระดับ L3+</th>
                    <th className="py-1.5 pr-2 font-semibold text-right">มีหลักฐาน</th>
                    <th className="py-1.5 font-semibold"></th>
                  </tr>
                </thead>
                <tbody>
                  {data.skills.map((s) => (
                    <tr key={s.skillName} className="border-b border-gray-100">
                      <td className="py-1.5 pr-2 text-ink">
                        {s.skillName}
                        {s.layer && <span className="ml-1 text-[10px] text-teal">({LAYER_LABEL[s.layer]})</span>}
                      </td>
                      <td className="py-1.5 pr-2">{levelText(s.targetLevel)}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">{s.atTarget}/{data.memberCount}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">{s.atL3}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">{s.withEvidence}</td>
                      <td className="py-1.5">
                        {s.atRisk && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10.5px] font-semibold text-red-700" title="มีคนทำได้ระดับ L3 ขึ้นไปไม่เกิน 1 คน">
                            <AlertTriangle size={11} /> ทักษะเสี่ยง
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
