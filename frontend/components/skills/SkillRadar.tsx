"use client";

import { useMemo, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { SkillArea } from "@/lib/skills/types";

interface SkillRadarProps {
  areas: SkillArea[];
  // เรียกทุกครั้งที่ผู้ใช้ลาก vertex — ค่าที่ได้เป็น "การจำลอง" (what-if) เท่านั้น ไม่
  // ได้ถูกบันทึกที่ไหนทั้งสิ้น (ดูคอมเมนต์ในหน้า page.tsx ว่าทำไมถึงตั้งใจไม่ทำให้
  // การลากบันทึกคะแนนจริง — การประเมินจริงต้องผ่านหัวหน้างานเท่านั้น)
  onSimulate?: (next: SkillArea[]) => void;
  // คลิกชื่อทักษะ/จุดบนแกน = เลือกทักษะนั้น (เช่น เพื่อดู "ต้องเรียนรู้อะไรเพิ่ม")
  selectedSkill?: string;
  onSelect?: (skillName: string) => void;
}

const SIZE = 360;
const CENTER = SIZE / 2;
const RADIUS = 130;
const RINGS = [20, 40, 60, 80, 100];

function pointFor(index: number, count: number, value: number) {
  const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
  const r = (Math.max(0, Math.min(100, value)) / 100) * RADIUS;
  return { x: CENTER + r * Math.cos(angle), y: CENTER + r * Math.sin(angle), angle };
}

// ชื่อทักษะยาวจะล้นขอบ SVG — ตัดให้สั้นแล้วแสดงชื่อเต็มใน <title> แทน
const LABEL_MAX = 16;
const shortLabel = (name: string) => (name.length > LABEL_MAX ? `${name.slice(0, LABEL_MAX - 1)}…` : name);

function polygonPoints(values: number[]) {
  return values.map((v, i) => pointFor(i, values.length, v)).map((p) => `${p.x},${p.y}`).join(" ");
}

// ลากไปทางไหนก็ได้รอบจุด — โปรเจกต์ค่ากลับไปตามแนวแกนของทักษะนั้น (ระยะจากจุด
// ศูนย์กลาง ไม่ใช่ตำแหน่ง x/y ดิบ) แล้วแปลงกลับเป็นคะแนน 0-100
function scoreFromPointer(clientX: number, clientY: number, svgEl: SVGSVGElement, angle: number): number {
  const rect = svgEl.getBoundingClientRect();
  const scaleX = SIZE / rect.width;
  const scaleY = SIZE / rect.height;
  const x = (clientX - rect.left) * scaleX - CENTER;
  const y = (clientY - rect.top) * scaleY - CENTER;
  // Project the pointer vector onto the axis direction (cos/sin of this
  // vertex's angle) — dragging perpendicular to the axis barely moves the
  // score, dragging along it moves it fully, which feels natural.
  const projected = x * Math.cos(angle) + y * Math.sin(angle);
  const score = Math.round((projected / RADIUS) * 100);
  return Math.max(0, Math.min(100, score));
}

// Skill Workspace — เรดาร์ชาร์ตวาดเองด้วย SVG ล้วน (ไม่พึ่ง chart library ตามที่
// เอกสารออกแบบกำหนด) ลากจุดบนแกนไหนก็ได้เพื่อ "จำลอง" ว่าถ้าคะแนนทักษะนั้นเปลี่ยน
// ไป Priority/Unlocks จะเปลี่ยนตามอย่างไร — ไม่บันทึกอะไรจริง (ดู onSimulate)
export default function SkillRadar({ areas, onSimulate, selectedSkill, onSelect }: SkillRadarProps) {
  const [simulated, setSimulated] = useState<number[] | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingIndex = useRef<number | null>(null);

  const baseScores = useMemo(() => areas.map((a) => a.score), [areas]);
  const targetScores = useMemo(() => areas.map((a) => a.targetLevel), [areas]);
  const activeScores = simulated ?? baseScores;
  const isSimulating = simulated !== null;

  const handlePointerDown = (index: number) => (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    draggingIndex.current = index;
    onSelect?.(areas[index].skillName);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const index = draggingIndex.current;
    if (index === null || !svgRef.current) return;
    const { angle } = pointFor(index, areas.length, activeScores[index]);
    const nextScore = scoreFromPointer(e.clientX, e.clientY, svgRef.current, angle);
    const next = [...activeScores];
    next[index] = nextScore;
    setSimulated(next);
    onSimulate?.(areas.map((a, i) => ({ ...a, score: next[i] })));
  };

  const handlePointerUp = () => {
    draggingIndex.current = null;
  };

  const resetSimulation = () => {
    setSimulated(null);
    onSimulate?.(areas);
  };

  if (areas.length === 0) {
    return <div className="sw-radar-empty">ยังไม่มีข้อมูลทักษะสำหรับพนักงานคนนี้</div>;
  }

  return (
    <div className="sw-radar-wrap">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="sw-radar-svg"
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        {/* Grid rings */}
        {RINGS.map((ring) => (
          <polygon key={ring} className="sw-radar-ring" points={polygonPoints(areas.map(() => ring))} />
        ))}
        {/* Axes + labels */}
        {areas.map((a, i) => {
          const outer = pointFor(i, areas.length, 100);
          const labelPoint = pointFor(i, areas.length, 118);
          return (
            <g key={a.skillName}>
              <line className="sw-radar-axis" x1={CENTER} y1={CENTER} x2={outer.x} y2={outer.y} />
              <text
                className={`sw-radar-label ${onSelect ? "sw-radar-label--clickable" : ""} ${selectedSkill === a.skillName ? "sw-radar-label--selected" : ""}`}
                onClick={onSelect ? () => onSelect(a.skillName) : undefined}
                x={labelPoint.x}
                y={labelPoint.y}
                textAnchor={Math.abs(labelPoint.x - CENTER) < 4 ? "middle" : labelPoint.x > CENTER ? "start" : "end"}
              >
                <title>{a.skillName}</title>
                {shortLabel(a.skillName)}
              </text>
            </g>
          );
        })}
        {/* Target polygon (dashed) */}
        <polygon className="sw-radar-target" points={polygonPoints(targetScores)} />
        {/* Score polygon (solid, draggable vertices) */}
        <polygon className={`sw-radar-score ${isSimulating ? "sw-radar-score--simulating" : ""}`} points={polygonPoints(activeScores)} />
        {areas.map((a, i) => {
          const p = pointFor(i, areas.length, activeScores[i]);
          return (
            <circle
              key={a.skillName}
              className={`sw-radar-handle ${selectedSkill === a.skillName ? "sw-radar-handle--selected" : ""}`}
              cx={p.x}
              cy={p.y}
              r={7}
              onPointerDown={handlePointerDown(i)}
            >
              <title>{`${a.skillName}: ${activeScores[i]}`}</title>
            </circle>
          );
        })}
      </svg>
      <div className="sw-radar-footer">
        <span className="sw-radar-legend">
          <span className="sw-radar-legend-dot sw-radar-legend-dot--score" /> คะแนนปัจจุบัน
          <span className="sw-radar-legend-dot sw-radar-legend-dot--target" /> เป้าหมาย
        </span>
        {isSimulating && (
          <button type="button" className="sw-radar-reset" onClick={resetSimulation}>
            <RotateCcw size={12} /> เลิกจำลอง — กลับค่าจริง
          </button>
        )}
      </div>
      {isSimulating && <div className="sw-radar-sim-badge">โหมดจำลอง (what-if) — ค่านี้ยังไม่ถูกบันทึก ไม่ใช่คะแนนจริง</div>}
    </div>
  );
}
