"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Pencil, Plus, Search, X } from "lucide-react";
import { api, Competency, CompetencySkill, CourseSkillOverview, CourseSkillOverviewRow, SkillCoverage } from "@/lib/api";

// น้ำหนักแบบเข้าใจง่าย — เก็บเป็นตัวเลข 0–100 ใน course_skill_weights เหมือนเดิม
// น้ำหนักเดิมที่ไม่ตรง 100/50/20 จะคงค่าเดิมไว้จนกว่าจะเปลี่ยนระดับเอง
export const TIERS = [
  { key: "primary", label: "หลัก", weight: 100 },
  { key: "secondary", label: "รอง", weight: 50 },
  { key: "supporting", label: "เสริม", weight: 20 },
] as const;
export const tierOf = (weight: number) => (weight >= 80 ? TIERS[0] : weight >= 40 ? TIERS[1] : TIERS[2]);

const COVERAGE: Record<SkillCoverage, { label: string; cls: string; dot: string }> = {
  mapped: { label: "ผูกทักษะแล้ว", cls: "bg-green-50 text-green-800", dot: "🟢" },
  quiz_only: { label: "มีจากข้อสอบเท่านั้น", cls: "bg-amber-50 text-amber-800", dot: "🟡" },
  none: { label: "ยังไม่มีทักษะ", cls: "bg-red-50 text-red-700", dot: "🔴" },
};

const STATUS_LABEL: Record<string, string> = {
  published: "เผยแพร่",
  draft: "ร่าง",
  review: "รอตรวจ",
  ready: "พร้อมเผยแพร่",
  needs_revision: "ต้องแก้ไข",
};

// ระดับสูงสุดที่ "การเรียนคอร์สนี้" ให้ได้ (learningLevelFor ฝั่ง backend)
function levelHint(level?: string): string {
  const n = Math.floor(Number.parseInt(level ?? "", 10) / 100);
  if (!Number.isFinite(n) || n < 1) return "";
  if (n === 1) return "คอร์สระดับ 101 ให้ L1 (ได้ L2 ถ้าทำแบบทดสอบทักษะนั้นได้ดี)";
  return `คอร์สระดับ ${n}01 ให้ L2 (ได้ L3 ถ้ามีงานปฏิบัติผ่าน) · L4–L5 ต้องให้หัวหน้าประเมิน`;
}

type Weighted = { skillName: string; weight: number };
type Suggestion = Weighted & { reason: string };

function SkillSetEditor({
  title,
  hint,
  initial,
  suggestions,
  catalog,
  competencies,
  onSkillCreated,
  onSave,
  onCancel,
}: {
  title: string;
  hint?: string;
  initial: Weighted[];
  suggestions: Suggestion[];
  catalog: CompetencySkill[];
  competencies: Competency[];
  onSkillCreated: (skill: CompetencySkill) => void;
  onSave: (weights: Weighted[]) => Promise<void>;
  onCancel: () => void;
}) {
  const [items, setItems] = useState<Weighted[]>(initial);
  const [query, setQuery] = useState("");
  const [newCompetency, setNewCompetency] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const has = (name: string) => items.some((i) => i.skillName === name);
  const add = (skillName: string, weight: number = TIERS[0].weight) => {
    if (!skillName || has(skillName)) return;
    setItems((cur) => [...cur, { skillName, weight }]);
  };
  const open = suggestions.filter((s) => !has(s.skillName));
  const needle = query.trim().toLowerCase();
  const matches = needle ? catalog.filter((s) => s.name.toLowerCase().includes(needle) && !has(s.name)).slice(0, 8) : [];
  const exact = catalog.some((s) => s.name.toLowerCase() === needle);
  const activeCompetencies = competencies.filter((c) => c.status !== "archived");

  const createSkill = async () => {
    if (!query.trim() || !newCompetency) return;
    setError(null);
    try {
      const created = await api.competency.addSkill(newCompetency, query.trim());
      onSkillCreated(created);
      add(created.name);
      setQuery("");
    } catch (err: any) {
      setError(err.message);
    }
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(items);
    } catch (err: any) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-teal/40 bg-white p-3 flex flex-col gap-3" role="region" aria-label={title}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[13px] font-bold text-ink">{title}</div>
          {hint && <div className="text-[11px] text-muted">{hint}</div>}
        </div>
        <button onClick={onCancel} aria-label="ปิด" className="text-muted hover:text-ink">
          <X size={16} />
        </button>
      </div>

      <div className="flex flex-col gap-1.5">
        {items.length === 0 && <div className="text-[12px] text-muted">ยังไม่มีทักษะ — เพิ่มจากทักษะแนะนำหรือค้นหาด้านล่าง</div>}
        {items.map((item) => (
          <div key={item.skillName} className="flex items-center gap-2 text-[12.5px]">
            <span className="flex-1 text-ink">{item.skillName}</span>
            <select
              value={tierOf(item.weight).key}
              aria-label={`น้ำหนักของ ${item.skillName}`}
              onChange={(e) => {
                const tier = TIERS.find((t) => t.key === e.target.value)!;
                setItems((cur) => cur.map((i) => (i.skillName === item.skillName ? { ...i, weight: tier.weight } : i)));
              }}
              className="rounded-lg border border-gray-200 px-2 py-1 text-[12px]"
            >
              {TIERS.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
            <button
              onClick={() => setItems((cur) => cur.filter((i) => i.skillName !== item.skillName))}
              aria-label={`ลบ ${item.skillName}`}
              className="text-muted hover:text-red"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>

      {open.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11.5px] font-semibold text-muted">ทักษะแนะนำ</span>
            <button
              onClick={() => open.forEach((s) => add(s.skillName, s.weight))}
              className="text-[11.5px] font-semibold text-teal"
            >
              รับทั้งหมด ({open.length})
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {open.map((s) => (
              <button
                key={s.skillName}
                onClick={() => add(s.skillName, s.weight)}
                title={s.reason}
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-teal/60 px-2.5 py-0.5 text-[11.5px] text-ink hover:bg-[#F5F6F8]"
              >
                <Plus size={11} /> {s.skillName} <span className="text-muted">· {s.reason}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <label className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาทักษะในแคตตาล็อก หรือพิมพ์ชื่อทักษะใหม่"
            aria-label="ค้นหาทักษะ"
            className="w-full rounded-lg border border-gray-200 pl-7 pr-3 py-1.5 text-[12px]"
          />
        </label>
        {matches.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {matches.map((s) => (
              <button
                key={s.skillId}
                onClick={() => {
                  add(s.name);
                  setQuery("");
                }}
                className="rounded-full border border-gray-200 bg-[#F5F6F8] px-2.5 py-0.5 text-[11.5px] text-ink hover:border-teal"
              >
                + {s.name}
                {s.competencyName && <span className="text-muted"> · {s.competencyName}</span>}
              </button>
            ))}
          </div>
        )}
        {needle && !exact && (
          <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
            <span className="text-muted">ไม่มี "{query.trim()}" ในแคตตาล็อก — สร้างใหม่ในกลุ่ม</span>
            <select
              value={newCompetency}
              onChange={(e) => setNewCompetency(e.target.value)}
              aria-label="กลุ่มความสามารถของทักษะใหม่"
              className="rounded-lg border border-gray-200 px-2 py-1 text-[11.5px]"
            >
              <option value="">— เลือกกลุ่ม —</option>
              {activeCompetencies.map((c) => (
                <option key={c.competencyId} value={c.competencyId}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              onClick={createSkill}
              disabled={!newCompetency}
              className="rounded-lg bg-ink px-2.5 py-1 text-white font-semibold disabled:opacity-40"
            >
              สร้างทักษะ
            </button>
          </div>
        )}
      </div>

      {error && <div className="text-[11.5px] text-red">บันทึกไม่สำเร็จ: {error}</div>}
      <div className="flex gap-2">
        <button onClick={save} disabled={saving} className="rounded-lg bg-teal px-4 py-1.5 text-[12px] font-bold text-white disabled:opacity-50">
          {saving ? "กำลังบันทึก..." : "บันทึก"}
        </button>
        <button onClick={onCancel} className="rounded-lg border border-gray-200 px-4 py-1.5 text-[12px] text-ink">
          ยกเลิก
        </button>
      </div>
    </div>
  );
}

function SkillChips({ course }: { course: CourseSkillOverviewRow }) {
  if (course.mapped.length) {
    return (
      <div className="flex flex-wrap gap-1">
        {course.mapped.map((s) => (
          <span key={s.skillName} className="rounded-full border border-gray-200 bg-[#F5F6F8] px-2 py-0.5 text-[11px] text-ink">
            {s.skillName} <span className="text-muted">· {tierOf(s.weight).label}</span>
          </span>
        ))}
      </div>
    );
  }
  if (course.quizSkills.length) {
    return (
      <div className="flex flex-wrap gap-1">
        {course.quizSkills.map((s) => (
          <span key={s.skillName} className="rounded-full border border-dashed border-amber-300 px-2 py-0.5 text-[11px] text-ink" title={`ข้อสอบวัด ${s.questionCount} ข้อ`}>
            {s.skillName}
          </span>
        ))}
      </div>
    );
  }
  return <span className="text-[11.5px] text-muted">—</span>;
}

// แท็บ "คอร์ส → ทักษะ" (แอดมิน): ทุกคอร์สในระบบ (ทุกสถานะ) จัดกลุ่มตามผลิตภัณฑ์
// แก้การผูกทักษะได้ในที่เดียว + ชุดทักษะประจำผลิตภัณฑ์ (ตั้งล่วงหน้าก่อนคอร์สเข้าระบบได้)
export function CourseSkillCatalog() {
  const [data, setData] = useState<CourseSkillOverview | null>(null);
  const [catalog, setCatalog] = useState<CompetencySkill[]>([]);
  const [competencies, setCompetencies] = useState<Competency[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"courses" | "products">("courses");
  const [q, setQ] = useState("");
  const [product, setProduct] = useState("");
  const [coverage, setCoverage] = useState<"" | SkillCoverage>("");
  const [editing, setEditing] = useState<string | null>(null);
  const [newProduct, setNewProduct] = useState("");

  const load = () =>
    api.skillMapping
      .overview()
      .then(setData)
      .catch((err) => setError(err.message));

  useEffect(() => {
    load();
    api.competency.list().then(setCatalog).catch(() => setCatalog([]));
    api.competency.listCompetencies().then(setCompetencies).catch(() => setCompetencies([]));
  }, []);

  const onSkillCreated = (skill: CompetencySkill) => setCatalog((cur) => [...cur, skill]);

  const courses = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data?.courses ?? []).filter(
      (c) =>
        (!product || (product === "__none__" ? !c.product : c.product === product)) &&
        (!coverage || c.coverage === coverage) &&
        (!needle ||
          c.title.toLowerCase().includes(needle) ||
          c.mapped.some((s) => s.skillName.toLowerCase().includes(needle)) ||
          c.quizSkills.some((s) => s.skillName.toLowerCase().includes(needle)))
    );
  }, [data, q, product, coverage]);

  const groups = useMemo(() => {
    const map = new Map<string, CourseSkillOverviewRow[]>();
    for (const c of courses) map.set(c.product ?? "", [...(map.get(c.product ?? "") ?? []), c]);
    return [...map.entries()];
  }, [courses]);

  if (error && !data) return <div className="text-[12px] text-red bg-redbg rounded-lg px-3 py-2">โหลดไม่สำเร็จ: {error}</div>;
  if (!data) return <div className="text-[12.5px] text-muted">กำลังโหลด...</div>;

  const templateOf = (p: string | null) => data.products.find((x) => x.product === p)?.template ?? [];

  const courseSuggestions = (c: CourseSkillOverviewRow): Suggestion[] => {
    const out = new Map<string, Suggestion>();
    for (const s of c.quizSkills) out.set(s.skillName, { skillName: s.skillName, weight: TIERS[1].weight, reason: `ข้อสอบวัด ${s.questionCount} ข้อ` });
    for (const t of templateOf(c.product)) if (!out.has(t.skillName)) out.set(t.skillName, { ...t, reason: `ชุดทักษะ ${c.product}` });
    for (const other of data.courses) {
      if (other.courseId === c.courseId || !c.product || other.product !== c.product) continue;
      for (const s of other.mapped) if (!out.has(s.skillName)) out.set(s.skillName, { skillName: s.skillName, weight: TIERS[2].weight, reason: `คอร์สอื่นใน ${c.product}` });
    }
    return [...out.values()];
  };

  const productSuggestions = (p: string): Suggestion[] => {
    const out = new Map<string, Suggestion>();
    for (const c of data.courses.filter((x) => x.product === p)) {
      for (const s of c.mapped) if (!out.has(s.skillName)) out.set(s.skillName, { ...s, reason: `ผูกกับ ${c.title}` });
      for (const s of c.quizSkills) if (!out.has(s.skillName)) out.set(s.skillName, { skillName: s.skillName, weight: TIERS[1].weight, reason: `ข้อสอบ ${c.title}` });
    }
    return [...out.values()];
  };

  const { totals } = data;
  const cards: { label: string; value: number; filter: "" | SkillCoverage }[] = [
    { label: "คอร์สทั้งหมด", value: totals.courses, filter: "" },
    { label: `${COVERAGE.mapped.dot} ผูกทักษะแล้ว`, value: totals.mapped, filter: "mapped" },
    { label: `${COVERAGE.quiz_only.dot} มีจากข้อสอบเท่านั้น`, value: totals.quizOnly, filter: "quiz_only" },
    { label: `${COVERAGE.none.dot} ยังไม่มีทักษะ`, value: totals.none, filter: "none" },
  ];
  const productIds = data.products.map((p) => p.product);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[12px] text-muted">
        เรียนคอร์สไหนผ่านแล้วได้ทักษะอะไร — แก้การผูกทักษะของทุกคอร์ส (ทั้งที่เผยแพร่แล้วและฉบับร่าง) ได้ที่นี่ และตั้ง "ชุดทักษะประจำผลิตภัณฑ์"
        ไว้ล่วงหน้า เพื่อให้คอร์สใหม่ที่จะเข้าระบบได้ทักษะแนะนำทันที
      </p>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map((c) => (
          <button
            key={c.label}
            onClick={() => {
              setView("courses");
              setCoverage(c.filter);
            }}
            className={`rounded-xl border bg-white p-3 text-left hover:border-teal ${coverage === c.filter && view === "courses" ? "border-teal" : "border-gray-200"}`}
          >
            <div className="text-[11.5px] text-muted">{c.label}</div>
            <div className="text-2xl font-bold tabular-nums text-ink">{c.value}</div>
          </button>
        ))}
      </div>

      {totals.publishedWithoutMapping > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-[12px] text-red-800" role="status">
          ⚠️ มี {totals.publishedWithoutMapping} คอร์สที่เผยแพร่แล้วแต่ยังไม่ได้ผูกทักษะ — ผู้เรียนที่เรียนจบคอร์สเหล่านี้จะไม่ได้ทักษะจากคอร์ส
          (ยังได้จากข้อสอบถ้าข้อสอบติดแท็กทักษะไว้)
        </div>
      )}

      <div className="flex gap-1 border-b border-gray-200" role="tablist">
        {([
          ["courses", "รายคอร์ส"],
          ["products", "ชุดทักษะประจำผลิตภัณฑ์"],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={view === key}
            onClick={() => {
              setView(key);
              setEditing(null);
            }}
            className={`px-3 py-1.5 text-[12.5px] font-semibold -mb-px border-b-2 ${view === key ? "border-teal text-ink" : "border-transparent text-muted"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {view === "courses" && (
        <>
          <div className="flex flex-wrap items-end gap-2">
            <label className="relative flex-1 min-w-[200px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="ค้นหาชื่อคอร์ส หรือชื่อทักษะที่อยากได้"
                aria-label="ค้นหาคอร์สหรือทักษะ"
                className="w-full rounded-lg border border-gray-200 pl-8 pr-3 py-2 text-[12.5px]"
              />
            </label>
            <select value={product} onChange={(e) => setProduct(e.target.value)} aria-label="กรองตามผลิตภัณฑ์" className="rounded-lg border border-gray-200 px-2.5 py-2 text-[12.5px]">
              <option value="">ทุกผลิตภัณฑ์</option>
              {productIds.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
              <option value="__none__">(ไม่ระบุผลิตภัณฑ์)</option>
            </select>
            <select value={coverage} onChange={(e) => setCoverage(e.target.value as "" | SkillCoverage)} aria-label="กรองตามสถานะการผูกทักษะ" className="rounded-lg border border-gray-200 px-2.5 py-2 text-[12.5px]">
              <option value="">ทุกสถานะ</option>
              <option value="mapped">ผูกทักษะแล้ว</option>
              <option value="quiz_only">มีจากข้อสอบเท่านั้น</option>
              <option value="none">ยังไม่มีทักษะ</option>
            </select>
          </div>

          {groups.length === 0 && <div className="text-[12px] text-muted text-center py-6">ไม่พบคอร์สตามเงื่อนไข</div>}
          {groups.map(([groupProduct, rows]) => (
            <section key={groupProduct || "__none__"} className="rounded-2xl border border-gray-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-3 py-2">
                <div className="text-[13px] font-bold text-ink">
                  {groupProduct || "ไม่ระบุผลิตภัณฑ์"} <span className="font-normal text-muted">· {rows.length} คอร์ส</span>
                </div>
                {groupProduct && (
                  <span className="text-[11px] text-muted">
                    ชุดทักษะประจำผลิตภัณฑ์: {templateOf(groupProduct).length ? `${templateOf(groupProduct).length} ทักษะ` : "ยังไม่ได้ตั้ง"}
                  </span>
                )}
              </div>
              <ul>
                {rows.map((c) => (
                  <li key={c.courseId} className="border-b border-gray-50 px-3 py-2 last:border-0">
                    <div className="flex flex-wrap items-start gap-2">
                      <div className="min-w-[220px] flex-1">
                        <Link href={`/course/${c.courseId}`} className="text-[12.5px] font-semibold text-ink hover:text-teal">
                          {c.title}
                        </Link>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px]">
                          {c.level && <span className="text-muted">{c.level}</span>}
                          <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-gray-700">{STATUS_LABEL[c.status] ?? c.status}</span>
                          <span className={`rounded-full px-1.5 py-0.5 font-semibold ${COVERAGE[c.coverage].cls}`}>{COVERAGE[c.coverage].label}</span>
                        </div>
                      </div>
                      <div className="flex-[2] min-w-[200px]">
                        <SkillChips course={c} />
                      </div>
                      <button
                        onClick={() => setEditing(editing === c.courseId ? null : c.courseId)}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 text-[11.5px] font-semibold text-ink hover:border-teal"
                      >
                        <Pencil size={12} /> {c.mapped.length ? "แก้ไข" : "ผูกทักษะ"}
                      </button>
                    </div>
                    {editing === c.courseId && (
                      <div className="mt-2">
                        <SkillSetEditor
                          title={`ทักษะที่ได้เมื่อเรียนผ่าน: ${c.title}`}
                          hint={levelHint(c.level)}
                          initial={c.mapped}
                          suggestions={courseSuggestions(c)}
                          catalog={catalog}
                          competencies={competencies}
                          onSkillCreated={onSkillCreated}
                          onCancel={() => setEditing(null)}
                          onSave={async (weights) => {
                            await api.skillMapping.setForCourse(c.courseId, weights);
                            setEditing(null);
                            await load();
                          }}
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}

      {view === "products" && (
        <div className="flex flex-col gap-3">
          <p className="text-[12px] text-muted">
            ชุดทักษะของแต่ละผลิตภัณฑ์ (ตาม tag ของคอร์ส) ใช้เป็นทักษะแนะนำของทุกคอร์สในผลิตภัณฑ์นั้น — ตั้งได้ก่อนคอร์สเข้าระบบ
            ชุดนี้ไม่ได้ให้ทักษะกับผู้เรียนเอง ต้องผูกที่คอร์สจริงอีกครั้ง
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={newProduct}
              onChange={(e) => setNewProduct(e.target.value)}
              placeholder="เพิ่มผลิตภัณฑ์ที่ยังไม่มีในรายการ เช่น NLG"
              aria-label="ชื่อผลิตภัณฑ์ใหม่"
              className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px]"
            />
            <button
              onClick={() => {
                const p = newProduct.trim();
                if (!p) return;
                if (!productIds.includes(p)) setData({ ...data, products: [...data.products, { product: p, courseCount: 0, template: [] }] });
                setEditing(`product:${p}`);
                setNewProduct("");
              }}
              className="rounded-lg bg-ink px-3 py-1.5 text-[12px] font-semibold text-white"
            >
              เพิ่ม
            </button>
          </div>
          <div className="rounded-2xl border border-gray-200 bg-white">
            {data.products.length === 0 && <div className="p-4 text-[12px] text-muted">ยังไม่มีผลิตภัณฑ์</div>}
            <ul>
              {data.products.map((p) => (
                <li key={p.product} className="border-b border-gray-50 px-3 py-2 last:border-0">
                  <div className="flex flex-wrap items-start gap-2">
                    <div className="min-w-[160px] flex-1">
                      <div className="text-[12.5px] font-semibold text-ink">{p.product}</div>
                      <div className="text-[11px] text-muted">
                        {p.name && p.name !== p.product ? `${p.name} · ` : ""}
                        {p.courseCount ? `${p.courseCount} คอร์สในระบบ` : "ยังไม่มีคอร์สในระบบ"}
                      </div>
                    </div>
                    <div className="flex-[2] min-w-[200px] flex flex-wrap gap-1">
                      {p.template.length === 0 ? (
                        <span className="text-[11.5px] text-muted">ยังไม่ได้ตั้งชุดทักษะ</span>
                      ) : (
                        p.template.map((t) => (
                          <span key={t.skillName} className="rounded-full border border-gray-200 bg-[#F5F6F8] px-2 py-0.5 text-[11px] text-ink">
                            {t.skillName} <span className="text-muted">· {tierOf(t.weight).label}</span>
                          </span>
                        ))
                      )}
                    </div>
                    <button
                      onClick={() => setEditing(editing === `product:${p.product}` ? null : `product:${p.product}`)}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 text-[11.5px] font-semibold text-ink hover:border-teal"
                    >
                      <Pencil size={12} /> {p.template.length ? "แก้ไข" : "ตั้งชุดทักษะ"}
                    </button>
                  </div>
                  {editing === `product:${p.product}` && (
                    <div className="mt-2">
                      <SkillSetEditor
                        title={`ชุดทักษะประจำผลิตภัณฑ์ ${p.product}`}
                        initial={p.template}
                        suggestions={productSuggestions(p.product)}
                        catalog={catalog}
                        competencies={competencies}
                        onSkillCreated={onSkillCreated}
                        onCancel={() => setEditing(null)}
                        onSave={async (weights) => {
                          await api.skillMapping.setProductTemplate(p.product, weights);
                          setEditing(null);
                          await load();
                        }}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
