"use client";

import { Radar } from "lucide-react";
import { DepartmentSkillOverview } from "@/components/skills/DepartmentSkillOverview";
import "@/styles/skill-workspace.css";

// ผู้บริหาร: ความพร้อมทักษะรายแผนก (จำนวนคนต่อทักษะ ไม่เปิดระดับรายบุคคล) และทักษะเสี่ยง
export default function ExecutiveSkillsPage() {
  return (
    <div className="sw-root p-8 max-w-5xl mx-auto">
      <div className="flex items-center gap-2 mb-1">
        <Radar size={20} className="text-teal" />
        <h1 className="font-bold text-2xl text-ink">ทักษะรายแผนก</h1>
      </div>
      <p className="text-[12.5px] text-muted mb-4">
        จำนวนคนที่ถึงเป้าหมายในแต่ละทักษะ และทักษะเสี่ยง (มีคนทำได้ระดับ L3 ขึ้นไปไม่เกิน 1 คน)
      </p>
      <DepartmentSkillOverview />
    </div>
  );
}
