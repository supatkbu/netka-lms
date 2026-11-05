import { describe, expect, it } from "vitest";
import { DiscussionTopic } from "@/lib/api";
import { effectiveTopicStatus, isTopicOverSla, matchesDiscussionSearch, sortDiscussionTopics } from "./discussion-feed-model";

const topic = (overrides: Partial<DiscussionTopic> = {}): DiscussionTopic => ({
  topicId: "topic-1", title: "ติดตั้ง NDPP", categoryId: "cat-1", topicType: "question", authorId: "u-1",
  authorDisplayName: "สมชาย Support", productTag: "NDPP", relatedSkill: "Network", urgency: "normal",
  visibility: "public_company", status: "unanswered", isPinned: false, promotedToKnowledgeBase: false,
  problem: "เชื่อมต่อฐานข้อมูลไม่ได้", aiAssisted: false, confirmedRedacted: true, confirmedSearchedDuplicates: true,
  confirmedNoCustomerData: true, confirmedAiChecked: true, confirmedSensitiveReview: true, viewCount: 3, replyCount: 0,
  createdAt: "2026-08-24T00:00:00.000Z", updatedAt: "2026-08-24T00:00:00.000Z",
  isRedactedRequested: false, isHidden: false, ...overrides,
});

describe("discussion feed model", () => {
  it.each(["ติดตั้ง", "ฐานข้อมูล", "NDPP", "network", "สมชาย", "support"])("searches Thai/English across all required fields: %s", (query) => {
    expect(matchesDiscussionSearch(topic(), query)).toBe(true);
  });

  it("keeps category-filtered input and sorts high importance first without mutation", () => {
    const original = [topic({ topicId: "normal" }), topic({ topicId: "high", urgency: "high" })];
    expect(sortDiscussionTopics(original, "urgent_first").map((item) => item.topicId)).toEqual(["high", "normal"]);
    expect(original.map((item) => item.topicId)).toEqual(["normal", "high"]);
  });
});

describe("effectiveTopicStatus / isTopicOverSla", () => {
  it("does not show 'answered' for a topic that has zero replies", () => {
    expect(effectiveTopicStatus(topic({ status: "answered", replyCount: 0 }))).toBe("unanswered");
    expect(effectiveTopicStatus(topic({ status: "verified", replyCount: 0 }))).toBe("unanswered");
    expect(effectiveTopicStatus(topic({ status: "answered", replyCount: 2 }))).toBe("answered");
    expect(effectiveTopicStatus(topic({ status: "resolved", replyCount: 0 }))).toBe("resolved");
  });

  it("only flags 'เกิน SLA' while a topic still lacks a real answer", () => {
    const old = { createdAt: "2020-01-01T00:00:00.000Z" };
    expect(isTopicOverSla(topic({ ...old, status: "answered", replyCount: 1 }), 16)).toBe(false);
    expect(isTopicOverSla(topic({ ...old, status: "answered", replyCount: 0 }), 16)).toBe(true);
    expect(isTopicOverSla(topic({ ...old, status: "unanswered", replyCount: 0 }), 16)).toBe(true);
    expect(isTopicOverSla(topic({ ...old, status: "resolved", replyCount: 0 }), 16)).toBe(false);
  });
});
