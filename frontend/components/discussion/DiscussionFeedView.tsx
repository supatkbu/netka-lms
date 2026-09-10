"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { AlertTriangle, ExternalLink, Eye, MessageSquare, Pin, Plus, Rss, Search, ShieldCheck, User } from "lucide-react";
import { api, DiscussionCategorySummary, DiscussionTopic, DiscussionTopicStatus } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { DiscussionSortOption, matchesDiscussionSearch, sortDiscussionTopics } from "@/lib/discussion-feed-model";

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

// Mirrors DiscussionTopicService.SLA_HOURS_BY_CATEGORY — client-side copy
// only used to show an "เกิน SLA" hint on the feed; the real enforcement
// lives on the backend (see the topic detail page, which trusts the
// backend's own isOverSla() instead of recomputing).
const SLA_HOURS_BY_CATEGORY: Record<string, number> = {
  general_knowledge: 16,
  course_discussion: 8,
  technical_support: 8,
  project_experience: 4,
};

function isOverSla(topic: DiscussionTopic, categoryKey?: string): boolean {
  if (topic.status === "resolved" || topic.status === "closed") return false;
  const slaHours = categoryKey ? SLA_HOURS_BY_CATEGORY[categoryKey] ?? 16 : 16;
  const hoursElapsed = (Date.now() - new Date(topic.createdAt).getTime()) / (1000 * 60 * 60);
  return hoursElapsed > slaHours;
}

type QuickFilter = "all" | "mine" | "following" | "kb";

type SortOption = DiscussionSortOption;

const SORT_LABELS: Record<SortOption, string> = {
  newest: "ใหม่ล่าสุด",
  most_replies: "ตอบมากสุด",
  unanswered: "ยังไม่มีคำตอบ",
  urgent_first: "ความสำคัญสูงก่อน",
};

function SortSelect({ value, onChange }: { value: SortOption; onChange: (v: SortOption) => void }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as SortOption)}
      className="text-[12.5px] border border-gray-200 rounded-lg px-2.5 py-1.5 text-ink bg-white"
    >
      {(Object.keys(SORT_LABELS) as SortOption[]).map((key) => (
        <option key={key} value={key}>
          เรียง: {SORT_LABELS[key]}
        </option>
      ))}
    </select>
  );
}

// Shared by all 4 role zones (employee /discussion, manager
// /manager/discussion, executive /executive/discussion, admin
// /admin/discussion) so the data and rendering are guaranteed identical —
// only the route prefix (basePath) differs per role.
export function DiscussionFeedView({ basePath }: { basePath: string }) {
  const { data: session } = useSession();
  const userId = session?.userId;
  const configuredSupportUrl = process.env.NEXT_PUBLIC_SUPPORT_URL?.trim();
  const isExternalSupportUrl = !!configuredSupportUrl && /^https:\/\//i.test(configuredSupportUrl);
  // /support is an authenticated, first-party support intake route. An
  // explicitly configured HTTPS service may replace it, but the urgent-help
  // button is never absent merely because an environment value is unset.
  const supportUrl = isExternalSupportUrl ? configuredSupportUrl : "/support";

  const [categories, setCategories] = useState<DiscussionCategorySummary[]>([]);
  const [topics, setTopics] = useState<DiscussionTopic[]>([]);
  const [followedTopicIds, setFollowedTopicIds] = useState<Set<string>>(new Set());
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("all");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [titleSearch, setTitleSearch] = useState("");
  const deferredSearch = useDeferredValue(titleSearch);
  const [sortBy, setSortBy] = useState<SortOption>("newest");

  // Read the header search's ?q= without useSearchParams — that hook forces
  // this page out of static prerendering unless wrapped in <Suspense> (same
  // workaround as admin/courses/page.tsx).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) setTitleSearch(q);
  }, []);

  const load = () => {
    if (!userId) return;
    setLoading(true);
    setLoadError(null);
    Promise.all([
      api.discussion.categories.list(),
      api.discussion.topics.list({ categoryId: activeCategoryId ?? undefined, mine: quickFilter === "mine", q: deferredSearch || undefined }),
      api.discussion.follow.followedTopics().catch(() => []),
    ])
      .then(([cats, ts, follows]) => {
        setCategories(cats);
        setTopics(ts);
        setFollowedTopicIds(new Set(follows.map((f) => f.topicId!).filter(Boolean)));
      })
      .catch((err) => setLoadError(err.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, [userId, activeCategoryId, quickFilter, deferredSearch]);

  const categoryKeyById = useMemo(() => Object.fromEntries(categories.map((c) => [c.categoryId, c.key])), [categories]);
  const categoryNameById = useMemo(() => Object.fromEntries(categories.map((c) => [c.categoryId, c.name])), [categories]);

  const visibleTopics = useMemo(() => {
    let base: DiscussionTopic[];
    if (quickFilter === "following") base = topics.filter((t) => followedTopicIds.has(t.topicId));
    // Knowledge Base — resolved topics a moderator/author has explicitly
    // promoted (see the "โปรโมทเป็น Knowledge Base" action on the topic
    // detail page), collected here so solved threads are easy to find again
    // instead of scrolling back through the whole feed.
    else base = quickFilter === "kb" ? topics.filter((t) => t.promotedToKnowledgeBase) : topics;
    if (deferredSearch.trim()) {
      const q = deferredSearch.trim().toLocaleLowerCase("th-TH");
      base = base.filter((topic) => matchesDiscussionSearch(topic, q));
    }
    return sortDiscussionTopics(base, sortBy);
  }, [topics, quickFilter, followedTopicIds, deferredSearch, sortBy]);
  const isSearching = titleSearch !== deferredSearch;

  if (!userId || loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;
  if (loadError) return <div className="p-8 text-sm text-red">โหลดข้อมูลไม่สำเร็จ: {loadError}</div>;

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-1 flex-wrap gap-3">
        <div>
          <h1 className="font-bold text-2xl text-ink">กระดานสนทนา</h1>
          <p className="text-[13px] text-muted mt-1">
            ถาม-ตอบและแบ่งปันความรู้จากงานจริง — ไม่ใช่ช่องทางแจ้งปัญหาเร่งด่วนหรือระบบล่ม (แจ้งผ่านช่องทาง Support จริงแทน)
          </p>
          <div className="mt-2 flex items-center gap-3">
            <a
              href={supportUrl}
              target={isExternalSupportUrl ? "_blank" : undefined}
              rel={isExternalSupportUrl ? "noopener noreferrer" : undefined}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red/30 px-3 py-1.5 text-[12px] font-semibold text-red"
              aria-label="เปิดช่องทางแจ้งปัญหาเร่งด่วน"
            >
              <AlertTriangle size={13} aria-hidden="true" /> แจ้งปัญหาเร่งด่วน
              {isExternalSupportUrl && <ExternalLink size={12} aria-hidden="true" />}
            </a>
          </div>
        </div>
        <Link
          href={`${basePath}/new`}
          className="flex items-center gap-2 rounded-lg px-4 py-2 bg-ink text-white text-[12.5px] font-semibold"
        >
          <Plus size={14} /> ตั้งกระทู้ใหม่
        </Link>
      </div>

      <div className="grid grid-cols-3 md:grid-cols-5 gap-3 my-5">
        {categories.map((c) => (
          <button
            key={c.categoryId}
            onClick={() => setActiveCategoryId(activeCategoryId === c.categoryId ? null : c.categoryId)}
            className="text-left rounded-2xl border p-3.5 bg-white transition-shadow hover:shadow-sm"
            style={{ borderColor: activeCategoryId === c.categoryId ? "#14213D" : "#E5E7EB" }}
          >
            <div className="text-[12.5px] font-bold text-ink">{c.name}</div>
            <div className="text-[10.5px] text-muted mt-0.5" style={{ minHeight: 28 }}>
              {c.description}
            </div>
            <div className="flex items-center gap-2 mt-2">
              <span className="text-[11px] text-muted">{c.topicCount} กระทู้</span>
              {c.unansweredCount > 0 && <Pill tone="amber">รอตอบ {c.unansweredCount}</Pill>}
            </div>
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2 mb-5 flex-wrap">
        {(
          [
            ["all", "ทั้งหมด"],
            ["mine", "ของฉัน"],
            ["following", "กำลังติดตาม"],
            ["kb", "Knowledge Base"],
          ] as [QuickFilter, string][]
        ).map(([v, label]) => (
          <button
            key={v}
            onClick={() => setQuickFilter(v)}
            className={`rounded-full px-4 py-1.5 text-[12.5px] font-semibold border ${
              quickFilter === v ? "bg-ink text-white border-ink" : "bg-white text-gray-600 border-gray-200"
            }`}
          >
            {label}
          </button>
        ))}
        {activeCategoryId && (
          <button onClick={() => setActiveCategoryId(null)} className="text-[11.5px] text-muted underline">
            ล้างตัวกรองหมวดหมู่
          </button>
        )}
        <div className="flex items-center gap-2 ml-auto">
          <div className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5" style={{ width: 220 }}>
            <Search size={13} className="text-muted" aria-hidden="true" />
            <input
              value={titleSearch}
              onChange={(e) => setTitleSearch(e.target.value)}
              placeholder="ค้นหากระทู้"
              aria-label="ค้นหากระทู้จากชื่อ เนื้อหา แท็ก ผลิตภัณฑ์ หรือผู้เขียน"
              className="text-[12px] outline-none flex-1 min-w-0"
            />
          </div>
          <SortSelect value={sortBy} onChange={setSortBy} />
        </div>
      </div>
      <div className="mb-2 text-[11.5px] text-muted" role="status" aria-live="polite">
        {isSearching ? "กำลังค้นหา..." : `พบ ${visibleTopics.length} กระทู้`}
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden">
        {visibleTopics.length === 0 ? (
          <div className="px-5 py-10 text-center text-[13px] text-muted">
            {quickFilter === "following"
              ? "คุณยังไม่ได้ติดตามกระทู้ใด"
              : quickFilter === "mine"
              ? "คุณยังไม่เคยตั้งกระทู้"
              : quickFilter === "kb"
              ? "ยังไม่มีกระทู้ที่ถูกโปรโมทเป็น Knowledge Base"
              : "ยังไม่มีกระทู้ในหมวดนี้"}
          </div>
        ) : (
          visibleTopics.map((t, i) => {
            const overSla = isOverSla(t, categoryKeyById[t.categoryId]);
            const statusIntegrityValid =
              (t.status !== "resolved" || !!(t.acceptedReplyId && t.acceptedBy && t.acceptedAt)) &&
              (t.status !== "closed" || !!(t.closedBy && t.closedAt && t.closeReason?.trim()));
            const statusMeta = !statusIntegrityValid
              ? { label: "ข้อมูลสถานะไม่สมบูรณ์", tone: "red" as const }
              : STATUS_META[t.status];
            return (
              <Link
                key={t.topicId}
                href={`${basePath}/${t.topicId}`}
                className={`flex items-center gap-4 px-5 py-3.5 hover:bg-gray-50 ${i > 0 ? "border-t border-[#F0F0EC]" : ""}`}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    {t.isPinned && <Pin size={12} className="text-amber shrink-0" />}
                    {t.urgency === "high" && <Pill tone="red">ความสำคัญสูง</Pill>}
                    {categoryNameById[t.categoryId] && <Pill tone="sky">{categoryNameById[t.categoryId]}</Pill>}
                    <span className="text-[13.5px] font-semibold text-ink truncate">{t.title}</span>
                    {followedTopicIds.has(t.topicId) && <Rss size={11} className="text-teal shrink-0" />}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-muted flex-wrap">
                    <span className="flex items-center gap-1">
                      <User size={11} /> {t.authorDisplayName ?? t.authorId}
                    </span>
                    {t.productTag && <span>· {t.productTag}</span>}
                    {t.relatedSkill && <span>· {t.relatedSkill}</span>}
                    <span>· {new Date(t.createdAt).toLocaleDateString("th-TH")}</span>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {overSla && (
                    <span className="flex items-center gap-1 text-[11px] font-semibold text-red">
                      <AlertTriangle size={12} /> เกิน SLA
                    </span>
                  )}
                  <span className="flex items-center gap-1 text-[11.5px] text-muted" aria-label={`${t.replyCount} คำตอบ`}>
                    <MessageSquare size={12} aria-hidden="true" /> {t.replyCount} คำตอบ
                  </span>
                  <span aria-hidden="true" className="text-muted">·</span>
                  <span className="flex items-center gap-1 text-[11.5px] text-muted" aria-label={`${t.viewCount} ครั้งที่ดู`}>
                    <Eye size={12} aria-hidden="true" /> {t.viewCount} ครั้งที่ดู
                  </span>
                  {t.promotedToKnowledgeBase && (
                    <span title="อยู่ใน Knowledge Base">
                      <ShieldCheck size={14} className="text-teal" />
                    </span>
                  )}
                  <Pill tone={statusMeta.tone}>{statusMeta.label}</Pill>
                </div>
              </Link>
            );
          })
        )}
      </div>
    </div>
  );
}
