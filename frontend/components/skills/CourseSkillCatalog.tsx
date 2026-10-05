"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { api, CourseSkillEntry } from "@/lib/api";

// คอร์สที่เผยแพร่แล้ว → ทักษะที่ได้เมื่อเรียนผ่าน ค้นได้ทั้งชื่อคอร์สและชื่อทักษะ
// ("อยากได้ทักษะ X ต้องเรียนคอร์สไหน")
export function CourseSkillCatalog() {
  const [rows, setRows] = useState<CourseSkillEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    api.skillWorkspace
      .courseSkills()
      .then(setRows)
      .catch((err) => setError(err.message));
  }, []);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return rows ?? [];
    return (rows ?? []).filter(
      (c) => c.title.toLowerCase().includes(needle) || c.skills.some((s) => s.skillName.toLowerCase().includes(needle))
    );
  }, [rows, q]);

  if (error) return <div className="text-[12px] text-red bg-redbg rounded-lg px-3 py-2">โหลดไม่สำเร็จ: {error}</div>;
  if (!rows) return <div className="text-[12.5px] text-muted">กำลังโหลด...</div>;

  const withoutSkill = rows.filter((c) => c.skills.length === 0).length;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[12px] text-muted">
        เรียนคอร์สไหนผ่านแล้วได้ทักษะอะไร — มาจากการผูกคอร์สกับทักษะ (
        <Link href="/admin/skill-mapping" className="text-teal underline">
          Skill Mapping
        </Link>
        ) และทักษะที่ข้อสอบของคอร์สวัด
        {withoutSkill > 0 && ` · ${withoutSkill} คอร์สยังไม่ได้ผูกทักษะ`}
      </p>
      <label className="relative max-w-md">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ค้นหาชื่อคอร์ส หรือชื่อทักษะที่อยากได้"
          aria-label="ค้นหาคอร์สหรือทักษะ"
          className="w-full rounded-lg border border-gray-200 pl-8 pr-3 py-2 text-[12.5px]"
        />
      </label>
      <div className="rounded-2xl border border-gray-200 bg-white overflow-x-auto">
        <table className="w-full text-[12.5px]">
          <thead>
            <tr className="text-left text-muted border-b border-gray-200">
              <th className="py-2 px-3 font-semibold">คอร์ส</th>
              <th className="py-2 px-3 font-semibold">ระดับ</th>
              <th className="py-2 px-3 font-semibold">เรียนผ่านแล้วได้ทักษะ</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={3} className="py-6 text-center text-muted">
                  ไม่พบคอร์สหรือทักษะที่ค้นหา
                </td>
              </tr>
            )}
            {filtered.map((c) => (
              <tr key={c.courseId} className="border-b border-gray-100 align-top">
                <td className="py-2 px-3">
                  <Link href={`/course/${c.courseId}`} className="font-semibold text-ink hover:text-teal">
                    {c.title}
                  </Link>
                </td>
                <td className="py-2 px-3 text-muted whitespace-nowrap">{c.level ?? "–"}</td>
                <td className="py-2 px-3">
                  {c.skills.length === 0 ? (
                    <span className="text-[11.5px] text-muted">ยังไม่ได้ผูกทักษะ</span>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {c.skills.map((s) => (
                        <span
                          key={s.skillName}
                          className="rounded-full border border-gray-200 bg-[#F5F6F8] px-2 py-0.5 text-[11px] text-ink"
                          title={[
                            s.via.includes("mapping") ? "ผูกไว้ใน Skill Mapping" : null,
                            s.questionCount ? `ข้อสอบวัดทักษะนี้ ${s.questionCount} ข้อ` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        >
                          {s.skillName}
                        </span>
                      ))}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
