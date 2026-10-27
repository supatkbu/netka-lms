"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  AlertTriangle, Award, CheckCircle2, EyeOff, Flag, Lock, MessageSquare, Paperclip, Pin, PinOff, Rss, ShieldCheck, ThumbsUp, Trash2, X,
} from "lucide-react";
import {
  api,
  DiscussionAnswerType,
  DiscussionAttachment,
  DiscussionConfidenceLabel,
  DiscussionReply,
  DiscussionReportReason,
  DiscussionTopic,
  DiscussionTopicStatus,
} from "@/lib/api";
import { effectiveTopicStatus } from "@/lib/discussion-feed-model";
import { Pill } from "@/components/ui/Pill";
import { canModerateInView, canReopenInView } from "@/lib/view-permissions";

const STATUS_META: Record<DiscussionTopicStatus, { label: string; tone: "neutral" | "teal" | "amber" | "red" }> = {
  draft: { label: "ฉบับร่าง", tone: "neutral" },
  unanswered: { label: "ยังไม่มีคำตอบ", tone: "amber" },
  under_review: { label: "กำลังตรวจสอบ", tone: "amber" },
  answered: { label: "มีคำตอบแล้ว", tone: "neutral" },
  verified: { label: "ยืนยันโดยผู้เชี่ยวชาญ", tone: "teal" },
  needs_expert: { label: "ต้องการผู้เชี่ยวชาญ", tone: "red" },
  resolved: { label: "แก้ไขปัญหาแล้ว", tone: "teal" },
  closed: { label: "ปิดการสนทนา", tone: "neutral" },
};

const ANSWER_TYPE_LABEL: Record<DiscussionAnswerType, string> = {
  verification_approach: "แนวทางตรวจสอบ",
  solution: "วิธีแก้ปัญหา",
  concept_explanation: "อธิบายแนวคิด",
  project_experience: "ประสบการณ์จากโปรเจกต์",
  reference_doc: "อ้างอิงเอกสาร",
  need_more_info: "ขอข้อมูลเพิ่มเติม",
};

const CONFIDENCE_LABEL: Record<DiscussionConfidenceLabel, string> = {
  confirmed: "ยืนยันแล้ว",
  hypothesis: "สมมติฐาน",
  experimental: "ทดลอง",
  needs_verification: "ต้องตรวจสอบเพิ่ม",
  version_specific: "เฉพาะเวอร์ชัน",
};

const TIER_META: Record<string, { label: string; tone: "neutral" | "teal" | "amber" }> = {
  community: { label: "ชุมชน", tone: "neutral" },
  helpful: { label: "มีประโยชน์", tone: "amber" },
  verified: { label: "ยืนยันโดยผู้เชี่ยวชาญ", tone: "teal" },
};

const REPORT_REASONS: { value: DiscussionReportReason; label: string }[] = [
  { value: "off_topic", label: "นอกประเด็น" },
  { value: "personal_data_leak", label: "รั่วไหลข้อมูลส่วนบุคคล" },
  { value: "secret_leak", label: "รั่วไหลข้อมูลลับ" },
  { value: "harassment", label: "การคุกคาม" },
  { value: "spam", label: "สแปม" },
  { value: "duplicate", label: "ซ้ำกับกระทู้อื่น" },
  { value: "other", label: "อื่นๆ" },
];

function ReportForm({ onSubmit, onCancel }: { onSubmit: (reason: DiscussionReportReason, details: string) => void; onCancel: () => void }) {
  const [reason, setReason] = useState<DiscussionReportReason>("off_topic");
  const [details, setDetails] = useState("");
  return (
    <div className="rounded-lg bg-redbg p-3 mt-2">
      <select value={reason} onChange={(e) => setReason(e.target.value as DiscussionReportReason)} className="rounded border border-gray-200 px-2 py-1 text-[11.5px] mb-2 w-full">
        {REPORT_REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
      </select>
      <input value={details} onChange={(e) => setDetails(e.target.value)} placeholder="รายละเอียดเพิ่มเติม (ถ้ามี)" className="rounded border border-gray-200 px-2 py-1 text-[11.5px] w-full mb-2" />
      <div className="flex gap-2">
        <button onClick={() => onSubmit(reason, details)} className="rounded bg-red text-white text-[11px] font-semibold px-3 py-1">ส่งรายงาน</button>
        <button onClick={onCancel} className="rounded border border-gray-200 text-[11px] px-3 py-1">ยกเลิก</button>
      </div>
    </div>
  );
}

// Shared by all 4 role zones — see DiscussionFeedView.tsx for why basePath
// is the only thing that varies per role. topicId is passed in explicitly
// (each wrapper route reads it from its own [topicId] segment) rather than
// re-derived here via useParams, since the param key is identical across
// all 4 routes anyway but this keeps the component's data dependency explicit.
export function DiscussionTopicDetailView({ basePath, topicId }: { basePath: string; topicId: string }) {
  const router = useRouter();
  const { data: session } = useSession();
  const userId = session?.userId;
  const roles = session?.roles ?? [];
  const canModerateHint = canModerateInView(basePath, roles);
  const canReopen = canReopenInView(basePath, roles);

  const [topic, setTopic] = useState<DiscussionTopic | null>(null);
  const [replies, setReplies] = useState<DiscussionReply[]>([]);
  const [attachments, setAttachments] = useState<DiscussionAttachment[]>([]);
  const [categoryName, setCategoryName] = useState("");
  const [isFollowing, setIsFollowing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reportingTarget, setReportingTarget] = useState<{ topicId?: string; replyId?: string } | null>(null);

  const load = () => {
    if (!topicId) return;
    setLoading(true);
    setLoadError(null);
    Promise.all([
      api.discussion.topics.get(topicId),
      api.discussion.replies.list(topicId),
      api.discussion.attachments.list(topicId),
      api.discussion.categories.list(),
      api.discussion.follow.followedTopics().catch(() => []),
    ])
      .then(([t, r, a, cats, follows]) => {
        setTopic(t);
        setReplies(r);
        setAttachments(a);
        setCategoryName(cats.find((c) => c.categoryId === t.categoryId)?.name ?? "-");
        setIsFollowing(follows.some((f) => f.topicId === t.topicId));
      })
      .catch((err) => setLoadError(err.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, [topicId]);

  // ---- Reply composer ----
  const [replyBody, setReplyBody] = useState("");
  const [answerType, setAnswerType] = useState<DiscussionAnswerType>("solution");
  const [confidenceLabel, setConfidenceLabel] = useState<DiscussionConfidenceLabel>("confirmed");
  const [replyAiAssisted, setReplyAiAssisted] = useState(false);
  const [replyAiExplanation, setReplyAiExplanation] = useState("");
  const [replySubmitting, setReplySubmitting] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [replyWarnings, setReplyWarnings] = useState<string[] | null>(null);

  const submitReply = async (e: FormEvent) => {
    e.preventDefault();
    setReplyError(null);
    setReplyWarnings(null);
    if (!replyBody.trim()) return;
    if (replyAiAssisted && replyAiExplanation.trim().length < 10) {
      setReplyError("กฎข้อ 5 — ถ้าใช้ AI ช่วยตอบ ต้องอธิบายว่าใช้ช่วยส่วนใดด้วยความเข้าใจของตนเองอย่างน้อย 10 ตัวอักษร");
      return;
    }
    setReplySubmitting(true);
    try {
      await api.discussion.replies.create(topicId, {
        body: replyBody.trim(),
        answerType,
        confidenceLabel,
        authorDisplayName: session?.user?.name ?? undefined,
        aiAssisted: replyAiAssisted,
        aiAssistedExplanation: replyAiAssisted ? replyAiExplanation.trim() : undefined,
      });
      setReplyBody("");
      setReplyAiAssisted(false);
      setReplyAiExplanation("");
      load();
    } catch (err: any) {
      if (err.warnings) setReplyWarnings(err.warnings);
      setReplyError(err.message);
    } finally {
      setReplySubmitting(false);
    }
  };

  // Attachment downloads require a Bearer token (see backend's global
  // KeycloakGuard) — a plain <a href> can't attach one, so fetch it as an
  // authenticated blob first (same pattern as certificates/page.tsx).
  const downloadAttachment = async (attachmentId: string) => {
    try {
      const blob = await api.discussion.attachments.download(attachmentId);
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, "_blank");
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    } catch (err: any) {
      setActionError(err.message);
    }
  };

  const runAction = async (fn: () => Promise<any>) => {
    setActionError(null);
    try {
      await fn();
      load();
    } catch (err: any) {
      setActionError(err.message);
    }
  };

  const toggleFollow = () =>
    runAction(() => (isFollowing ? api.discussion.follow.unfollowTopic(topicId) : api.discussion.follow.followTopic(topicId)));

  const submitReport = (target: { topicId?: string; replyId?: string }, reason: DiscussionReportReason, details: string) =>
    runAction(async () => {
      await api.discussion.moderation.createReport({ ...target, reason, details: details || undefined, reportedByDisplayName: session?.user?.name ?? undefined });
      setReportingTarget(null);
    });

  const [resolving, setResolving] = useState(false);
  const [rootCauseSummary, setRootCauseSummary] = useState("");
  const submitResolve = () =>
    runAction(async () => {
      if (rootCauseSummary.trim().length < 15) throw new Error("กรุณาเขียนสรุป Root Cause อย่างน้อย 15 ตัวอักษร (กฎข้อ 8)");
      if (!topic?.acceptedReplyId) throw new Error("กรุณาเลือกคำตอบที่ช่วยแก้ปัญหาก่อนเปลี่ยนสถานะเป็น RESOLVED");
      await api.discussion.topics.resolve(topicId, rootCauseSummary.trim(), topic.acceptedReplyId);
      setResolving(false);
      setRootCauseSummary("");
    });

  const [hidingReplyId, setHidingReplyId] = useState<string | null>(null);
  const [hideReason, setHideReason] = useState("");
  const submitHide = (replyId: string) =>
    runAction(async () => {
      if (!hideReason.trim()) throw new Error("กรุณาระบุเหตุผลในการซ่อนคำตอบนี้");
      await api.discussion.moderation.hideReply(replyId, hideReason.trim(), session?.user?.name ?? undefined);
      setHidingReplyId(null);
      setHideReason("");
    });

  // Workflow 33 ขั้นตอน "ซ่อนหรือลบ" — topic-level counterpart to submitHide
  // above. Backend enforces who actually may act (admin/manager/course
  // Instructor/product SME — see DiscussionModerationService.canModerateTopic);
  // this button is unconditional like the reply "verify" button elsewhere in
  // this file, not gated by a frontend role guess.
  const [hidingTopic, setHidingTopic] = useState(false);
  const submitHideTopic = () =>
    runAction(async () => {
      if (!hideReason.trim()) throw new Error("กรุณาระบุเหตุผลในการซ่อนกระทู้นี้");
      await api.discussion.moderation.hideTopic(topicId, hideReason.trim(), session?.user?.name ?? undefined);
      setHidingTopic(false);
      setHideReason("");
    });
  const restoreTopic = () =>
    runAction(() => api.discussion.moderation.restoreTopic(topicId, "กู้คืนกระทู้", session?.user?.name ?? undefined));

  const deleteTopic = async () => {
    if (!window.confirm("ลบกระทู้นี้ถาวร? ตอบกลับ ไฟล์แนบ และรายงานทั้งหมดของกระทู้จะถูกลบและกู้คืนไม่ได้")) return;
    setActionError(null);
    try {
      await api.discussion.moderation.deleteTopic(topicId, "ลบโดยแอดมิน", session?.user?.name ?? undefined);
      router.push(basePath);
    } catch (err: any) {
      setActionError(err.message);
    }
  };

  const publishTopic = () => runAction(() => api.discussion.topics.publish(topicId));

  if (!userId || loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;
  if (loadError) return <div className="p-8 text-sm text-red">โหลดข้อมูลไม่สำเร็จ: {loadError}</div>;
  if (!topic) return null;

  const isAuthor = topic.authorId === userId;
  const isClosed = topic.status === "closed";
  const resolvedIntegrityValid = topic.status !== "resolved" || !!(topic.acceptedReplyId && topic.acceptedBy && topic.acceptedAt);
  const closedIntegrityValid = topic.status !== "closed" || !!(topic.closedBy && topic.closedAt && topic.closeReason?.trim());
  const statusIntegrityValid = resolvedIntegrityValid && closedIntegrityValid;
  const displayedStatus = statusIntegrityValid
    ? STATUS_META[effectiveTopicStatus(topic)]
    : { label: "ข้อมูลสถานะไม่สมบูรณ์", tone: "red" as const };
  const orderedReplies = topic.acceptedReplyId
    ? [...replies].sort((a, b) => Number(b.replyId === topic.acceptedReplyId) - Number(a.replyId === topic.acceptedReplyId))
    : replies;
  const closeTopic = () => {
    const reason = window.prompt("ระบุเหตุผลที่ปิดกระทู้");
    if (!reason?.trim()) return;
    runAction(() => api.discussion.topics.close(topicId, reason.trim(), session?.user?.name ?? undefined));
  };

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <button onClick={() => router.push(basePath)} className="text-[12px] text-muted mb-4 hover:underline">
        ← กลับไปหน้ากระดานสนทนา
      </button>

      <div className="rounded-2xl border border-gray-200 bg-white p-6 mb-5">
        <div className="flex items-start justify-between gap-3 flex-wrap mb-2">
          <div className="flex items-center gap-2 flex-wrap">
            {topic.isPinned && <Pin size={14} className="text-muted" />}
            <h1 className="font-bold text-xl text-ink">{topic.title}</h1>
          </div>
          <Pill tone={displayedStatus.tone}>{displayedStatus.label}</Pill>
        </div>

        {topic.status === "draft" && isAuthor && (
          <div className="rounded-lg bg-gray-50 border border-gray-200 p-3 mb-4 flex items-center justify-between gap-3 flex-wrap">
            <span className="text-[12px] text-muted">นี่คือฉบับร่าง — เห็นเฉพาะคุณเท่านั้น จนกว่าจะเผยแพร่</span>
            <button onClick={publishTopic} className="rounded-lg px-3 py-1.5 bg-teal text-white text-[12px] font-semibold">
              เผยแพร่กระทู้นี้
            </button>
          </div>
        )}

        {topic.isHidden && (
          <div className="rounded-lg bg-redbg border border-red/30 p-3 mb-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <span className="text-[12px] text-red font-semibold">
                กระทู้นี้ถูกซ่อนโดยผู้ดูแล — {topic.hiddenReason}
              </span>
              <button onClick={restoreTopic} className="rounded-lg px-3 py-1.5 border border-gray-200 text-[12px] font-semibold text-teal">
                กู้คืนกระทู้
              </button>
            </div>
          </div>
        )}
        {!statusIntegrityValid && (
          <div className="rounded-lg bg-redbg border border-red/30 p-3 mb-4 text-[12px] text-red" role="alert">
            สถานะกระทู้นี้ขาดข้อมูลบังคับ ระบบจึงไม่แสดงสถานะสำเร็จและไม่อนุญาตให้ดำเนินขั้นต่อไปจนกว่าผู้มีสิทธิ์จะแก้ข้อมูล
          </div>
        )}

        <div className="flex items-center gap-2 text-[12px] text-muted mb-4 flex-wrap">
          <span>{categoryName}</span>
          <span>· โดย {topic.authorDisplayName ?? topic.authorId}</span>
          {topic.authorPosition && <span>({topic.authorPosition})</span>}
          <span>· {new Date(topic.createdAt).toLocaleString("th-TH")}</span>
          {topic.productTag && <Pill tone="neutral">{topic.productTag}</Pill>}
          {topic.relatedSkill && <Pill tone="neutral">{topic.relatedSkill}</Pill>}
          {topic.urgency === "high" && <Pill tone="red">ความสำคัญสูง</Pill>}
          {topic.promotedToKnowledgeBase && (
            <span className="flex items-center gap-1 text-teal font-semibold">
              <ShieldCheck size={12} /> อยู่ใน Knowledge Base
            </span>
          )}
        </div>

        {topic.body && (
          <div className="mb-4 text-[13px] text-gray-700 whitespace-pre-wrap">{topic.body}</div>
        )}

        {topic.problem && (
          <div className="flex flex-col gap-3 mb-4 text-[13px]">
            <div><div className="font-semibold text-ink mb-0.5">ปัญหาที่พบ</div><div className="text-gray-700 whitespace-pre-wrap">{topic.problem}</div></div>
            {topic.desiredOutcome && <div><div className="font-semibold text-ink mb-0.5">ผลลัพธ์ที่ต้องการ</div><div className="text-gray-700 whitespace-pre-wrap">{topic.desiredOutcome}</div></div>}
            {topic.alreadyTried && <div><div className="font-semibold text-ink mb-0.5">สิ่งที่ตรวจสอบไปแล้ว</div><div className="text-gray-700 whitespace-pre-wrap">{topic.alreadyTried}</div></div>}
            {(topic.envProduct || topic.envVersion || topic.envOS || topic.envDatabase || topic.envNetwork || topic.envBrowserClient || topic.envDeploymentType) && (
              <div>
                <div className="font-semibold text-ink mb-1">สภาพแวดล้อม</div>
                <div className="flex flex-wrap gap-1.5">
                  {topic.envProduct && <Pill tone="neutral">Product: {topic.envProduct}</Pill>}
                  {topic.envVersion && <Pill tone="neutral">Version: {topic.envVersion}</Pill>}
                  {topic.envOS && <Pill tone="neutral">OS: {topic.envOS}</Pill>}
                  {topic.envDatabase && <Pill tone="neutral">DB: {topic.envDatabase}</Pill>}
                  {topic.envNetwork && <Pill tone="neutral">Network: {topic.envNetwork}</Pill>}
                  {topic.envBrowserClient && <Pill tone="neutral">Client: {topic.envBrowserClient}</Pill>}
                  {topic.envDeploymentType && <Pill tone="neutral">{topic.envDeploymentType}</Pill>}
                </div>
              </div>
            )}
            {topic.ownHypothesis && <div><div className="font-semibold text-ink mb-0.5">สมมติฐานของผู้ถาม</div><div className="text-gray-700 whitespace-pre-wrap">{topic.ownHypothesis}</div></div>}
          </div>
        )}

        {topic.aiAssisted && (
          <div className="text-[11.5px] text-muted mb-3 italic">
            เนื้อหานี้มีส่วนที่ใช้ AI ช่วยเขียน — {topic.aiAssistedExplanation}
          </div>
        )}

        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-4">
            {attachments.map((a) => (
              <button
                key={a.attachmentId}
                onClick={() => downloadAttachment(a.attachmentId)}
                className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 text-[11.5px] text-ink"
              >
                <Paperclip size={12} /> {a.fileName}
                {a.flaggedForSensitiveInfo && <AlertTriangle size={11} className="text-red" />}
              </button>
            ))}
          </div>
        )}

        {topic.rootCauseSummary && (
          <div className="rounded-lg bg-tealbg p-3 mb-4">
            <div className="text-[12px] font-bold text-teal mb-1">สรุป Root Cause</div>
            <div className="text-[12.5px] text-gray-700 whitespace-pre-wrap">{topic.rootCauseSummary}</div>
          </div>
        )}
        {topic.status === "resolved" && topic.acceptedReplyId && (
          <div className="rounded-lg border border-teal/30 bg-tealbg p-3 mb-4" role="status">
            <div className="text-[12px] font-bold text-teal">คำตอบที่ได้รับการยอมรับ</div>
            <div className="text-[11.5px] text-gray-700 mt-1">
              เลือกโดย {topic.acceptedByDisplayName ?? topic.acceptedBy ?? "ไม่พบข้อมูลผู้เลือก"}
              {topic.acceptedAt ? ` · ${new Date(topic.acceptedAt).toLocaleString("th-TH")}` : ""}
            </div>
          </div>
        )}

        {actionError && <div className="text-[12px] text-red mb-3">{actionError}</div>}

        <div className="flex items-center gap-2 flex-wrap pt-3 border-t border-gray-100">
          <button onClick={toggleFollow} className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold border ${isFollowing ? "bg-tealbg text-teal border-teal" : "border-gray-200 text-gray-600"}`}>
            <Rss size={13} /> {isFollowing ? "กำลังติดตาม" : "ติดตามกระทู้นี้"}
          </button>
          {isAuthor && topic.status !== "resolved" && topic.status !== "closed" && (
            resolving ? (
              <div className="flex items-center gap-2 flex-1">
                <input value={rootCauseSummary} onChange={(e) => setRootCauseSummary(e.target.value)} placeholder="สรุป Root Cause (อย่างน้อย 15 ตัวอักษร)" className="flex-1 rounded-lg border border-gray-200 px-3 py-1.5 text-[12px]" />
                <button onClick={submitResolve} className="rounded-lg px-3 py-1.5 bg-teal text-white text-[12px] font-semibold">บันทึก</button>
                <button onClick={() => setResolving(false)} aria-label="ยกเลิกการสรุปผล"><X size={14} className="text-muted" /></button>
              </div>
            ) : (
              <button onClick={() => setResolving(true)} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold border border-gray-200 text-teal">
                <CheckCircle2 size={13} /> ทำเครื่องหมายว่าแก้ไขปัญหาแล้ว
              </button>
            )
          )}
          {isAuthor && topic.status === "resolved" && resolvedIntegrityValid && (
            <button onClick={closeTopic} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold border border-gray-200 text-gray-600">
              <Lock size={13} /> ปิดการสนทนา
            </button>
          )}
          {canModerateHint && !isClosed && (
            <button onClick={closeTopic} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold border border-gray-200 text-gray-600">
              <Lock size={13} /> ปิดกระทู้ (ผู้ดูแล)
            </button>
          )}
          {canReopen && (
            <button onClick={deleteTopic} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold border border-red/40 text-red" title="เฉพาะแอดมิน — ลบถาวร">
              <Trash2 size={13} /> ลบกระทู้
            </button>
          )}
          {canReopen && isClosed && (
            <button onClick={() => runAction(() => api.discussion.topics.reopen(topicId))} className="rounded-lg px-3 py-1.5 text-[12px] font-semibold border border-gray-200 text-gray-600">
              เปิดกระทู้อีกครั้ง
            </button>
          )}
          {canModerateHint && (
            <button onClick={() => runAction(() => api.discussion.topics.pin(topicId, !topic.isPinned))} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold border border-gray-200 text-gray-600">
              {topic.isPinned ? <PinOff size={13} /> : <Pin size={13} />} {topic.isPinned ? "เลิกปักหมุด" : "ปักหมุด"}
            </button>
          )}
          {canModerateHint && topic.status === "resolved" && resolvedIntegrityValid && !topic.promotedToKnowledgeBase && (
            <button
              onClick={() => runAction(() => api.discussion.topics.promoteToKb(topicId, session?.user?.name ?? undefined))}
              className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold border border-gray-200 text-teal"
            >
              <Award size={13} /> โปรโมทเป็น Knowledge Base
            </button>
          )}
          {!topic.isHidden && (
            hidingTopic ? (
              <div className="flex items-center gap-1.5">
                <input value={hideReason} onChange={(e) => setHideReason(e.target.value)} placeholder="เหตุผลที่ซ่อนกระทู้นี้" className="rounded border border-gray-200 px-2 py-1 text-[11.5px]" />
                <button onClick={submitHideTopic} className="rounded bg-red text-white text-[11.5px] font-semibold px-2.5 py-1">ซ่อน</button>
                <button onClick={() => setHidingTopic(false)} aria-label="ยกเลิกการซ่อนกระทู้นี้"><X size={13} className="text-muted" /></button>
              </div>
            ) : (
              <button
                onClick={() => setHidingTopic(true)}
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold border border-gray-200 text-red"
                title="เฉพาะแอดมิน หัวหน้างาน ผู้สอนของรายวิชานี้ หรือผู้เชี่ยวชาญ Product นี้เท่านั้น"
              >
                <EyeOff size={13} /> ซ่อนกระทู้นี้
              </button>
            )
          )}
          <button onClick={() => setReportingTarget({ topicId: topic.topicId })} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold border border-gray-200 text-red ml-auto">
            <Flag size={13} /> รายงานกระทู้นี้
          </button>
        </div>
        {reportingTarget?.topicId === topic.topicId && (
          <ReportForm onSubmit={(reason, details) => submitReport({ topicId: topic.topicId }, reason, details)} onCancel={() => setReportingTarget(null)} />
        )}
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden mb-5">
        <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2">
          <MessageSquare size={15} className="text-teal" />
          <span className="text-[13.5px] font-bold text-ink">คำตอบ ({replies.length})</span>
        </div>
        {replies.length === 0 ? (
          <div className="px-5 py-8 text-center text-[13px] text-muted">ยังไม่มีคำตอบ — เป็นคนแรกที่ช่วยตอบ</div>
        ) : (
          orderedReplies.map((r, i) => (
            <div key={r.replyId} className={`px-5 py-4 ${i > 0 ? "border-t border-line" : ""}`}>
              <div className="flex items-center justify-between gap-3 flex-wrap mb-1.5">
                <div className="flex items-center gap-2 flex-wrap text-[12px]">
                  <span className="font-semibold text-ink">{r.authorDisplayName ?? r.authorId}</span>
                  {r.authorPosition && <span className="text-muted">({r.authorPosition})</span>}
                  <span className="text-muted">· {new Date(r.createdAt).toLocaleString("th-TH")}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Pill tone="neutral">{ANSWER_TYPE_LABEL[r.answerType]}</Pill>
                  <Pill tone={TIER_META[r.verificationTier].tone}>{TIER_META[r.verificationTier].label}</Pill>
                  <Pill tone="neutral">{CONFIDENCE_LABEL[r.confidenceLabel]}</Pill>
                  {topic.acceptedReplyId === r.replyId && <Pill tone="teal">คำตอบที่เลือก</Pill>}
                </div>
              </div>
              <div className="text-[13px] text-gray-700 whitespace-pre-wrap mb-2">{r.body}</div>
              {r.aiAssisted && <div className="text-[11px] text-muted italic mb-2">ใช้ AI ช่วยตอบ — {r.aiAssistedExplanation}</div>}
              {r.verificationTier === "verified" && r.verifiedByDisplayName && (
                <div className="text-[11px] text-teal mb-2">ยืนยันโดย {r.verifiedByDisplayName} ({r.verifiedByProductTag})</div>
              )}
              <div className="flex items-center gap-2 flex-wrap text-[11.5px]">
                <button onClick={() => runAction(() => api.discussion.replies.voteHelpful(r.replyId))} className="flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 font-semibold text-gray-600">
                  <ThumbsUp size={11} /> มีประโยชน์ ({r.helpfulVotes})
                </button>
                {isAuthor && !isClosed && (
                  <button onClick={() => runAction(() => api.discussion.replies.accept(r.replyId))} className="rounded-lg border border-gray-200 px-2.5 py-1 font-semibold text-teal">
                    เลือกเป็นคำตอบที่ช่วยแก้ปัญหา
                  </button>
                )}
                {r.verificationTier !== "verified" ? (
                  <button
                    onClick={() => runAction(() => api.discussion.replies.verify(r.replyId, session?.user?.name ?? undefined))}
                    className="rounded-lg border border-gray-200 px-2.5 py-1 font-semibold text-gray-600"
                    title="เฉพาะผู้เชี่ยวชาญ (SME) หรือ Instructor ที่ได้รับสิทธิ์จริงสำหรับ Product/รายวิชานี้เท่านั้น — แอดมินเพียงอย่างเดียวไม่มีสิทธิ์นี้"
                  >
                    ยืนยันคำตอบ (SME/Instructor)
                  </button>
                ) : (
                  <button onClick={() => runAction(() => api.discussion.replies.unverify(r.replyId))} className="rounded-lg border border-gray-200 px-2.5 py-1 font-semibold text-gray-600">
                    ยกเลิกการยืนยัน
                  </button>
                )}
                <button onClick={() => setReportingTarget({ replyId: r.replyId })} className="flex items-center gap-1 text-red font-semibold">
                  <Flag size={11} /> รายงาน
                </button>
                {canModerateHint && (
                  hidingReplyId === r.replyId ? (
                    <div className="flex items-center gap-1">
                      <input value={hideReason} onChange={(e) => setHideReason(e.target.value)} placeholder="เหตุผลที่ซ่อน" className="rounded border border-gray-200 px-2 py-1 text-[11px]" />
                      <button onClick={() => submitHide(r.replyId)} className="rounded bg-red text-white text-[11px] font-semibold px-2 py-1">ซ่อน</button>
                      <button onClick={() => setHidingReplyId(null)} aria-label="ยกเลิกการซ่อนคำตอบ"><X size={12} className="text-muted" /></button>
                    </div>
                  ) : (
                    <button onClick={() => setHidingReplyId(r.replyId)} className="text-red font-semibold">ซ่อนคำตอบนี้</button>
                  )
                )}
              </div>
              {reportingTarget?.replyId === r.replyId && (
                <ReportForm onSubmit={(reason, details) => submitReport({ replyId: r.replyId }, reason, details)} onCancel={() => setReportingTarget(null)} />
              )}
            </div>
          ))
        )}
      </div>

      {isClosed ? (
        <div className="rounded-2xl border border-gray-200 bg-gray-50 p-5 text-center text-[13px] text-muted">หัวข้อนี้ปิดการสนทนาแล้ว ไม่สามารถตอบเพิ่มได้</div>
      ) : (
        <form onSubmit={submitReply} className="rounded-2xl border border-gray-200 bg-white p-5 flex flex-col gap-3">
          <div className="text-[13.5px] font-bold text-ink">ตอบกระทู้นี้</div>
          <textarea
            value={replyBody}
            onChange={(e) => setReplyBody(e.target.value)}
            rows={3}
            placeholder="เขียนคำตอบของคุณ..."
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
          />
          <div className="flex gap-2 flex-wrap">
            <select value={answerType} onChange={(e) => setAnswerType(e.target.value as DiscussionAnswerType)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px]">
              {(Object.keys(ANSWER_TYPE_LABEL) as DiscussionAnswerType[]).map((t) => <option key={t} value={t}>{ANSWER_TYPE_LABEL[t]}</option>)}
            </select>
            <select value={confidenceLabel} onChange={(e) => setConfidenceLabel(e.target.value as DiscussionConfidenceLabel)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px]">
              {(Object.keys(CONFIDENCE_LABEL) as DiscussionConfidenceLabel[]).map((c) => <option key={c} value={c}>{CONFIDENCE_LABEL[c]}</option>)}
            </select>
          </div>
          <label className="flex items-center gap-2 text-[12px] text-ink">
            <input type="checkbox" checked={replyAiAssisted} onChange={(e) => setReplyAiAssisted(e.target.checked)} />
            คำตอบนี้มีส่วนที่ใช้ AI ช่วยเขียน
          </label>
          {replyAiAssisted && (
            <input
              value={replyAiExplanation}
              onChange={(e) => setReplyAiExplanation(e.target.value)}
              placeholder="อธิบายว่าใช้ AI ช่วยส่วนใด และเข้าใจ/ตรวจสอบด้วยตนเองอย่างไร"
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
            />
          )}
          {replyWarnings && (
            <div className="rounded-lg bg-redbg p-3 text-[11.5px] text-red">
              <div className="font-semibold flex items-center gap-1 mb-1"><AlertTriangle size={12} /> พบข้อมูลที่อาจเป็นความลับ — กรุณาแก้ไขก่อนส่งอีกครั้ง</div>
              <ul className="list-disc list-inside">{replyWarnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </div>
          )}
          {replyError && !replyWarnings && <div className="text-[12px] text-red">{replyError}</div>}
          <button type="submit" disabled={replySubmitting || !replyBody.trim()} className="self-end rounded-lg px-4 py-2 bg-primary text-primary-fg text-[12.5px] font-semibold disabled:opacity-50">
            {replySubmitting ? "กำลังส่ง..." : "ส่งคำตอบ"}
          </button>
        </form>
      )}
    </div>
  );
}
