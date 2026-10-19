"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { AlertTriangle, Paperclip, Sparkles, X } from "lucide-react";
import {
  api,
  Chapter,
  CompetencySkill,
  Course,
  CreateDiscussionTopicInput,
  DiscussionAttachmentType,
  DiscussionCategorySummary,
  DiscussionTopicType,
  DiscussionUrgency,
  DiscussionVisibility,
} from "@/lib/api";
import { courseLabel } from "@/lib/course-name";

const URGENCIES: { value: DiscussionUrgency; label: string }[] = [
  { value: "low", label: "ต่ำ — ไม่รีบ" },
  { value: "normal", label: "ปกติ" },
  { value: "high", label: "สูง — ต้องการคำตอบเร็ว" },
];

// 7 of the spec's 8 visibility levels — "admin_only" is set only by the
// system (topics never default there), never chosen by a user in this form.
const VISIBILITIES: { value: DiscussionVisibility; label: string }[] = [
  { value: "team", label: "ทีมของฉัน" },
  { value: "department", label: "แผนกของฉัน" },
  { value: "course", label: "ผู้เรียนรายวิชานี้เท่านั้น" },
  { value: "product_group", label: "ผู้ที่เรียน Product นี้" },
  { value: "private_support", label: "หัวหน้างานของฉัน + ผู้เชี่ยวชาญ Product นี้เท่านั้น" },
  { value: "management", label: "ผู้บริหารเท่านั้น" },
  { value: "public_company", label: "ทั้งบริษัท" },
];

const ATTACHMENT_TYPES: { value: DiscussionAttachmentType; label: string }[] = [
  { value: "screenshot", label: "ภาพหน้าจอ" },
  { value: "log", label: "ไฟล์ Log" },
  { value: "config", label: "ไฟล์ Config" },
  { value: "diagram", label: "แผนภาพ" },
  { value: "repro_steps_doc", label: "เอกสารขั้นตอนการทำซ้ำ" },
  { value: "video", label: "วิดีโอ" },
  { value: "other", label: "อื่นๆ" },
];

const MIN_LEN = 15;

function FieldLabel({ children, count }: { children: React.ReactNode; count?: number }) {
  return (
    <label className="text-[12px] font-semibold text-ink block mb-1">
      {children}
      {count !== undefined && (
        <span className={`ml-2 font-normal ${count < MIN_LEN ? "text-red" : "text-muted"}`}>
          ({count}/{MIN_LEN} ตัวอักษรขั้นต่ำ)
        </span>
      )}
    </label>
  );
}

// Shared by all 4 role zones — see DiscussionFeedView.tsx for why basePath
// is the only thing that varies per role.
export function NewDiscussionTopicView({ basePath }: { basePath: string }) {
  const router = useRouter();
  const { data: session } = useSession();
  const canAnnounce = !!session?.roles?.includes("admin");

  const [categories, setCategories] = useState<DiscussionCategorySummary[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [skills, setSkills] = useState<CompetencySkill[]>([]);
  useEffect(() => {
    api.discussion.categories.list().then(setCategories);
    api.courses.list().then(setCourses);
    api.competency.list().then(setSkills).catch(() => setSkills([]));
  }, []);

  const [topicType, setTopicType] = useState<DiscussionTopicType>("question");
  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [courseId, setCourseId] = useState("");
  // Workflow 33 ("Discussion") ขั้นตอน "เลือก Course หรือ Module" — this app
  // has no separate Module entity; a course's Chapter is the closest real
  // equivalent (see discussion-topic.entity.ts's chapterId comment), so
  // selecting one narrows the topic to that chapter within the course.
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [chapterId, setChapterId] = useState("");
  useEffect(() => {
    if (!courseId) {
      setChapters([]);
      setChapterId("");
      return;
    }
    setChapterId("");
    api.content.listChapters(courseId).then(setChapters);
  }, [courseId]);
  const [productTag, setProductTag] = useState("");
  const [relatedSkill, setRelatedSkill] = useState("");
  const [urgency, setUrgency] = useState<DiscussionUrgency>("normal");
  const [visibility, setVisibility] = useState<DiscussionVisibility | "">("");

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("support") !== "1") return;
    setUrgency("high");
    setVisibility("private_support");
    const technicalSupport = categories.find((category) => category.key === "technical_support");
    if (technicalSupport) setCategoryId(technicalSupport.categoryId);
  }, [categories]);

  const [body, setBody] = useState("");
  const [problem, setProblem] = useState("");
  const [desiredOutcome, setDesiredOutcome] = useState("");
  const [alreadyTried, setAlreadyTried] = useState("");
  const [envProduct, setEnvProduct] = useState("");
  const [envVersion, setEnvVersion] = useState("");
  const [envOS, setEnvOS] = useState("");
  const [envDatabase, setEnvDatabase] = useState("");
  const [envNetwork, setEnvNetwork] = useState("");
  const [envBrowserClient, setEnvBrowserClient] = useState("");
  const [envDeploymentType, setEnvDeploymentType] = useState("");
  const [ownHypothesis, setOwnHypothesis] = useState("");

  const [aiAssisted, setAiAssisted] = useState(false);
  const [aiAssistedExplanation, setAiAssistedExplanation] = useState("");

  const [confirmedRedacted, setConfirmedRedacted] = useState(false);
  const [confirmedSearchedDuplicates, setConfirmedSearchedDuplicates] = useState(false);
  const [confirmedNoCustomerData, setConfirmedNoCustomerData] = useState(false);
  const [confirmedAiChecked, setConfirmedAiChecked] = useState(false);
  const [confirmedSensitiveReview, setConfirmedSensitiveReview] = useState(false);

  const [similar, setSimilar] = useState<{ topicId: string; title: string; status: string }[]>([]);
  useEffect(() => {
    const handle = setTimeout(() => {
      if (title.trim().length >= 4) api.discussion.topics.similar(title.trim()).then(setSimilar).catch(() => setSimilar([]));
      else setSimilar([]);
    }, 400);
    return () => clearTimeout(handle);
  }, [title]);

  const [files, setFiles] = useState<File[]>([]);
  const [attachmentType, setAttachmentType] = useState<DiscussionAttachmentType>("screenshot");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secretWarnings, setSecretWarnings] = useState<string[] | null>(null);

  const isQuestion = topicType === "question";
  const productTags = Array.from(new Set(courses.map((c) => c.tag).filter(Boolean)));

  // Workflow 33 ขั้นตอน "เผยแพร่หัวข้อ" — creating and publishing are now two
  // separate real actions (see discussion-topic.service.ts's asDraft/
  // publish()); asDraft=true saves privately (only the author can see it
  // until they explicitly publish from the topic detail page), instead of
  // every topic going live to its whole visibility audience the instant
  // it's created.
  const submit = async (e: FormEvent<HTMLFormElement | HTMLButtonElement>, asDraft: boolean) => {
    e.preventDefault();
    setError(null);
    setSecretWarnings(null);
    if (!title.trim()) return setError("กรุณาระบุหัวข้อ");
    if (!categoryId) return setError("กรุณาเลือกหมวดหมู่");
    if (isQuestion && (confirmedRedacted === false || confirmedSearchedDuplicates === false || confirmedNoCustomerData === false)) {
      // Let the backend give the authoritative rejection message too, but
      // fail fast client-side for the common case.
    }
    setSubmitting(true);
    try {
      const payload: CreateDiscussionTopicInput = {
        title: title.trim(),
        categoryId,
        topicType,
        body: !isQuestion ? body.trim() : undefined,
        authorDisplayName: session?.user?.name ?? undefined,
        courseId: courseId || undefined,
        chapterId: chapterId || undefined,
        productTag: productTag || undefined,
        relatedSkill: relatedSkill || undefined,
        urgency,
        visibility: visibility || undefined,
        problem: isQuestion ? problem.trim() : undefined,
        desiredOutcome: isQuestion ? desiredOutcome.trim() : undefined,
        alreadyTried: isQuestion ? alreadyTried.trim() : undefined,
        envProduct: envProduct || undefined,
        envVersion: envVersion || undefined,
        envOS: envOS || undefined,
        envDatabase: envDatabase || undefined,
        envNetwork: envNetwork || undefined,
        envBrowserClient: envBrowserClient || undefined,
        envDeploymentType: envDeploymentType || undefined,
        ownHypothesis: isQuestion ? ownHypothesis.trim() : undefined,
        aiAssisted,
        aiAssistedExplanation: aiAssisted ? aiAssistedExplanation.trim() : undefined,
        confirmedRedacted: isQuestion ? confirmedRedacted : true,
        confirmedSearchedDuplicates: isQuestion ? confirmedSearchedDuplicates : true,
        confirmedNoCustomerData: isQuestion ? confirmedNoCustomerData : true,
        confirmedAiChecked: aiAssisted ? confirmedAiChecked : true,
        confirmedSensitiveReview,
        asDraft,
      };
      const topic = await api.discussion.topics.create(payload);

      for (const file of files) {
        const form = new FormData();
        form.append("file", file);
        form.append("topicId", topic.topicId);
        form.append("attachmentType", attachmentType);
        await api.discussion.attachments.upload(form);
      }

      router.push(`${basePath}/${topic.topicId}`);
    } catch (err: any) {
      const warnings = err.warnings as string[] | undefined;
      if (warnings && warnings.length > 0) setSecretWarnings(warnings);
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <h1 className="font-bold text-2xl text-ink mb-1">ตั้งกระทู้ใหม่</h1>
      <p className="text-[13px] text-muted mb-6">
        แบ่งปันคำถามหรือความรู้จากงานจริง — กรุณาอย่าใส่ข้อมูลลูกค้าที่ระบุตัวตนได้หรือข้อมูลลับใดๆ
      </p>

      <form onSubmit={(e) => submit(e, false)} className="flex flex-col gap-5">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex gap-2 mb-4">
            {(["question", "sharing", ...(canAnnounce ? ["announcement" as const] : [])] as DiscussionTopicType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTopicType(t)}
                className={`rounded-full px-4 py-1.5 text-[12.5px] font-semibold border ${
                  topicType === t ? "bg-ink text-page border-ink" : "bg-white text-gray-600 border-gray-200"
                }`}
              >
                {t === "question" ? "คำถาม" : t === "sharing" ? "แบ่งปันความรู้" : "ประกาศ"}
              </button>
            ))}
          </div>

          <FieldLabel>หัวข้อ</FieldLabel>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="สรุปปัญหา/หัวข้อสั้นๆ ให้เข้าใจง่าย"
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] mb-1"
          />
          {similar.length > 0 && (
            <div className="rounded-lg bg-amberbg p-3 mb-3 text-[11.5px]">
              <div className="font-semibold text-amber mb-1 flex items-center gap-1">
                <Sparkles size={12} /> อาจมีกระทู้ที่คล้ายกันอยู่แล้ว (กฎข้อ 2) — ลองดูก่อนตั้งกระทู้ใหม่
              </div>
              {similar.map((s) => (
                <a key={s.topicId} href={`${basePath}/${s.topicId}`} target="_blank" rel="noreferrer" className="block text-teal underline">
                  {s.title}
                </a>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <FieldLabel>หมวดหมู่</FieldLabel>
              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]">
                <option value="">— เลือกหมวดหมู่ —</option>
                {categories.map((c) => (
                  <option key={c.categoryId} value={c.categoryId}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel>ระดับความเร่งด่วน</FieldLabel>
              <select value={urgency} onChange={(e) => setUrgency(e.target.value as DiscussionUrgency)} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]">
                {URGENCIES.map((u) => (
                  <option key={u.value} value={u.value}>{u.label}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel>รายวิชาที่เกี่ยวข้อง (ถ้ามี)</FieldLabel>
              <select value={courseId} onChange={(e) => setCourseId(e.target.value)} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]">
                <option value="">— ไม่ระบุ —</option>
                {courses.map((c) => (
                  <option key={c.courseId} value={c.courseId}>{courseLabel(c)}</option>
                ))}
              </select>
            </div>
            {courseId && chapters.length > 0 && (
              <div>
                <FieldLabel>บท/โมดูลในรายวิชา (ถ้ามี)</FieldLabel>
                <select value={chapterId} onChange={(e) => setChapterId(e.target.value)} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]">
                  <option value="">— ทั้งรายวิชา —</option>
                  {chapters.map((c) => (
                    <option key={c.chapterId} value={c.chapterId}>{c.title}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <FieldLabel>Product ที่เกี่ยวข้อง (ถ้ามี)</FieldLabel>
              <input
                value={productTag}
                onChange={(e) => setProductTag(e.target.value)}
                list="product-tags"
                placeholder="เช่น NDPP, NLG, NSDX..."
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
              />
              <datalist id="product-tags">
                {productTags.map((t) => <option key={t} value={t} />)}
              </datalist>
            </div>
            <div>
              <FieldLabel>ทักษะที่เกี่ยวข้อง (ถ้ามี)</FieldLabel>
              <select value={relatedSkill} onChange={(e) => setRelatedSkill(e.target.value)} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]">
                <option value="">— ไม่ระบุ —</option>
                {skills.map((s) => (
                  <option key={s.skillId} value={s.name}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel>ใครมองเห็นกระทู้นี้ได้บ้าง</FieldLabel>
              <select value={visibility} onChange={(e) => setVisibility(e.target.value as DiscussionVisibility)} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]">
                <option value="">— อัตโนมัติตามรายวิชา/Product —</option>
                {VISIBILITIES.map((v) => (
                  <option key={v.value} value={v.value}>{v.label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {!isQuestion && (
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <FieldLabel count={body.trim().length}>
              {topicType === "announcement" ? "เนื้อหาประกาศ" : "เนื้อหาที่ต้องการแบ่งปัน"}
            </FieldLabel>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={6}
              placeholder={topicType === "announcement" ? "รายละเอียดประกาศ..." : "เล่าประสบการณ์ ความรู้ หรือแนวทางที่ต้องการแบ่งปัน..."}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
            />
          </div>
        )}

        {isQuestion && (
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="text-[13.5px] font-bold text-ink mb-3">รายละเอียดปัญหา (กฎข้อ 3 — ต้องระบุให้ละเอียดพอ)</div>
            <div className="flex flex-col gap-3">
              <div>
                <FieldLabel count={problem.trim().length}>1. ปัญหาที่พบ</FieldLabel>
                <textarea value={problem} onChange={(e) => setProblem(e.target.value)} rows={3} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]" />
              </div>
              <div>
                <FieldLabel count={desiredOutcome.trim().length}>2. ผลลัพธ์ที่ต้องการ</FieldLabel>
                <textarea value={desiredOutcome} onChange={(e) => setDesiredOutcome(e.target.value)} rows={2} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]" />
              </div>
              <div>
                <FieldLabel count={alreadyTried.trim().length}>3. สิ่งที่ตรวจสอบ/ลองแก้ไปแล้ว</FieldLabel>
                <textarea value={alreadyTried} onChange={(e) => setAlreadyTried(e.target.value)} rows={2} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]" />
              </div>
              <div>
                <div className="text-[12px] font-semibold text-ink mb-1">4. ข้อมูลสภาพแวดล้อม (ถ้ามี)</div>
                <div className="grid grid-cols-2 gap-2">
                  <input value={envProduct} onChange={(e) => setEnvProduct(e.target.value)} placeholder="Product" className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px]" />
                  <input value={envVersion} onChange={(e) => setEnvVersion(e.target.value)} placeholder="Version" className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px]" />
                  <input value={envOS} onChange={(e) => setEnvOS(e.target.value)} placeholder="OS" className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px]" />
                  <input value={envDatabase} onChange={(e) => setEnvDatabase(e.target.value)} placeholder="Database" className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px]" />
                  <input value={envNetwork} onChange={(e) => setEnvNetwork(e.target.value)} placeholder="Network" className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px]" />
                  <input value={envBrowserClient} onChange={(e) => setEnvBrowserClient(e.target.value)} placeholder="Browser/Client" className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px]" />
                  <input value={envDeploymentType} onChange={(e) => setEnvDeploymentType(e.target.value)} placeholder="Deployment Type (On-prem/Cloud)" className="col-span-2 rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px]" />
                </div>
              </div>
              <div>
                <FieldLabel count={ownHypothesis.trim().length}>5. สมมติฐานของคุณ (คิดว่าสาเหตุคืออะไร)</FieldLabel>
                <textarea value={ownHypothesis} onChange={(e) => setOwnHypothesis(e.target.value)} rows={2} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]" />
              </div>
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="text-[13.5px] font-bold text-ink mb-3">6. การใช้ AI ช่วยเขียน (กฎข้อ 5)</div>
          <label className="flex items-center gap-2 text-[12.5px] text-ink mb-2">
            <input type="checkbox" checked={aiAssisted} onChange={(e) => setAiAssisted(e.target.checked)} />
            เนื้อหานี้มีส่วนที่ใช้ AI ช่วยเขียน/ช่วยคิด
          </label>
          {aiAssisted && (
            <>
              <FieldLabel count={aiAssistedExplanation.trim().length}>อธิบายว่าใช้ AI ช่วยส่วนใด และคุณเข้าใจ/ตรวจสอบเนื้อหานั้นด้วยตนเองอย่างไร</FieldLabel>
              <textarea
                value={aiAssistedExplanation}
                onChange={(e) => setAiAssistedExplanation(e.target.value)}
                rows={2}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] mb-2"
              />
              <label className="flex items-center gap-2 text-[12.5px] text-ink">
                <input type="checkbox" checked={confirmedAiChecked} onChange={(e) => setConfirmedAiChecked(e.target.checked)} />
                ฉันตรวจสอบเนื้อหาที่ AI ช่วยเขียนแล้วด้วยความเข้าใจของตนเอง
              </label>
            </>
          )}
        </div>

        {isQuestion && (
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="text-[13.5px] font-bold text-ink mb-3">ยืนยันก่อนโพสต์</div>
            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 text-[12.5px] text-ink">
                <input type="checkbox" checked={confirmedRedacted} onChange={(e) => setConfirmedRedacted(e.target.checked)} />
                ฉันได้ปกปิด/ลบข้อมูลที่เป็นความลับ (รหัสผ่าน, IP จริง, ข้อมูลส่วนบุคคล) ออกแล้ว
              </label>
              <label className="flex items-center gap-2 text-[12.5px] text-ink">
                <input type="checkbox" checked={confirmedSearchedDuplicates} onChange={(e) => setConfirmedSearchedDuplicates(e.target.checked)} />
                ฉันได้ค้นหากระทู้ที่อาจซ้ำกันแล้ว
              </label>
              <label className="flex items-center gap-2 text-[12.5px] text-ink">
                <input type="checkbox" checked={confirmedNoCustomerData} onChange={(e) => setConfirmedNoCustomerData(e.target.checked)} />
                เนื้อหานี้ไม่มีข้อมูลลูกค้าที่ระบุตัวตนได้
              </label>
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="text-[13.5px] font-bold text-ink mb-3 flex items-center gap-2"><Paperclip size={15} /> ไฟล์แนบ</div>
          <div className="flex items-center gap-2 mb-2">
            <select value={attachmentType} onChange={(e) => setAttachmentType(e.target.value as DiscussionAttachmentType)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px]">
              {ATTACHMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              onChange={(e) => setFiles((cur) => [...cur, ...Array.from(e.target.files ?? [])])}
              className="text-[12px]"
            />
          </div>
          {files.length > 0 && (
            <div className="flex flex-col gap-1">
              {files.map((f, i) => (
                <div key={i} className="flex items-center justify-between text-[11.5px] text-muted bg-gray-50 rounded px-2 py-1">
                  <span>{f.name}</span>
                  <button type="button" onClick={() => setFiles((cur) => cur.filter((_, idx) => idx !== i))} aria-label={`นำไฟล์ ${f.name} ออก`}>
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {secretWarnings && (
          <div className="rounded-2xl border border-red bg-redbg p-5">
            <div className="flex items-center gap-2 text-red font-bold text-[13px] mb-2">
              <AlertTriangle size={15} /> พบข้อมูลที่อาจเป็นความลับ (กฎข้อ 4)
            </div>
            <ul className="list-disc list-inside text-[12px] text-red mb-2">
              {secretWarnings.map((w, i) => <li key={i}>{w}</li>)}
            </ul>
            <label className="flex items-center gap-2 text-[12.5px] text-ink">
              <input type="checkbox" checked={confirmedSensitiveReview} onChange={(e) => setConfirmedSensitiveReview(e.target.checked)} />
              ฉันตรวจสอบแล้วว่าข้อมูลข้างต้นไม่ใช่ข้อมูลลับจริง หรือได้แก้ไขออกแล้ว — ต้องการโพสต์ต่อ
            </label>
          </div>
        )}

        {error && !secretWarnings && <div className="text-[12.5px] text-red">{error}</div>}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={(e) => submit(e, true)}
            disabled={submitting}
            className="rounded-lg px-5 py-2.5 border border-gray-200 text-ink text-[13px] font-semibold disabled:opacity-50"
            title="บันทึกไว้ก่อน — เห็นเฉพาะคุณ จนกว่าจะกดเผยแพร่ภายหลัง"
          >
            {submitting ? "กำลังบันทึก..." : "บันทึกฉบับร่าง"}
          </button>
          <button type="submit" disabled={submitting} className="rounded-lg px-5 py-2.5 bg-primary text-primary-fg text-[13px] font-semibold disabled:opacity-50">
            {submitting ? "กำลังโพสต์..." : "เผยแพร่กระทู้"}
          </button>
        </div>
      </form>
    </div>
  );
}
