import { DiscussionTopic, DiscussionUrgency } from "@/lib/api";

export type DiscussionSortOption = "newest" | "most_replies" | "unanswered" | "urgent_first";

const URGENCY_RANK: Record<DiscussionUrgency, number> = { high: 0, normal: 1, low: 2 };

export function matchesDiscussionSearch(topic: DiscussionTopic, rawQuery: string): boolean {
  const query = rawQuery.normalize("NFKC").trim().toLocaleLowerCase("th-TH");
  if (!query) return true;
  return [topic.title, topic.body, topic.problem, topic.desiredOutcome, topic.alreadyTried, topic.ownHypothesis, topic.productTag, topic.relatedSkill, topic.authorDisplayName, topic.authorId]
    .filter(Boolean)
    .some((value) => String(value).normalize("NFKC").toLocaleLowerCase("th-TH").includes(query));
}

export function sortDiscussionTopics(list: DiscussionTopic[], sortBy: DiscussionSortOption): DiscussionTopic[] {
  const byNewest = (a: DiscussionTopic, b: DiscussionTopic) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  const sorted = [...list];
  if (sortBy === "most_replies") return sorted.sort((a, b) => b.replyCount - a.replyCount || byNewest(a, b));
  if (sortBy === "unanswered") {
    return sorted.sort((a, b) => Number(b.status === "unanswered") - Number(a.status === "unanswered") || byNewest(a, b));
  }
  if (sortBy === "urgent_first") {
    return sorted.sort((a, b) => URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency] || byNewest(a, b));
  }
  return sorted.sort(byNewest);
}
