"use client";

import { ArrowUpRight, Lock, Unlock } from "lucide-react";
import { SkillArea } from "@/lib/skills/types";
import { priorityList, unlocksFor } from "@/lib/skills/engine";

interface PriorityAndUnlocksProps {
  areas: SkillArea[];
}

// Skill Workspace — "ควรทำอะไรต่อ" (priority, เรียงจาก gap มากไปน้อย) และ "ทำแล้ว
// จะได้อะไร" (unlocks) สองแผงคู่กัน ใต้เรดาร์ชาร์ต — logic ล้วนอยู่ใน engine.ts
// (priorityList/unlocksFor) ไฟล์นี้แค่ render
export default function PriorityAndUnlocks({ areas }: PriorityAndUnlocksProps) {
  const priorities = priorityList(areas).filter((p) => p.gap > 0);
  const unlocks = unlocksFor(areas);

  return (
    <div className="sw-panels">
      <div className="sw-panel">
        <div className="sw-panel-title">
          <ArrowUpRight size={16} /> ลำดับความสำคัญ — ควรพัฒนาอะไรก่อน
        </div>
        {priorities.length === 0 ? (
          <div className="sw-panel-empty">ถึงเป้าหมายทุกทักษะแล้ว 🎉</div>
        ) : (
          <ol className="sw-priority-list">
            {priorities.slice(0, 6).map((p, i) => (
              <li key={p.skillName} className="sw-priority-item">
                <div className="sw-priority-rank">{i + 1}</div>
                <div className="sw-priority-body">
                  <div className="sw-priority-head">
                    <span className="sw-priority-name">{p.skillName}</span>
                    <span className="sw-priority-score">
                      {p.score} / {p.targetLevel}
                    </span>
                  </div>
                  <div className="sw-priority-reason">{p.reason}</div>
                  <div className="sw-priority-action">→ {p.suggestedAction}</div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="sw-panel">
        <div className="sw-panel-title">
          <Unlock size={16} /> อันล็อก — ถึงเกณฑ์แล้วทำอะไรได้เพิ่ม
        </div>
        <div className="sw-unlock-note">
          * รายการนี้เป็นตัวอย่าง (mock) รอหัวหน้าทีม Implementation รีวิว/ยืนยันก่อนใช้จริง
        </div>
        <ul className="sw-unlock-list">
          {unlocks.map((u) => (
            <li key={u.skillName} className={`sw-unlock-item ${u.unlocked ? "sw-unlock-item--unlocked" : ""}`}>
              {u.unlocked ? <Unlock size={14} /> : <Lock size={14} />}
              <div className="sw-unlock-body">
                <div className="sw-unlock-head">
                  <span className="sw-unlock-name">{u.skillName}</span>
                  <span className="sw-unlock-threshold">
                    {u.currentScore} / {u.thresholdScore}
                  </span>
                </div>
                <div className="sw-unlock-label">{u.unlocksLabel}</div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
