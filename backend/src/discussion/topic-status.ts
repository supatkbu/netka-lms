// Derived topic states that must agree with the reply count a reader sees.
// A topic's stored `status` can say "answered"/"verified" while it shows
// "0 replies" (e.g. status set by hand), which made the feed show
// "มีคำตอบแล้ว" next to "0 คำตอบ" and the insights say 0 unanswered.

type TopicLike = { status: string; replyCount: number };

const FINISHED = new Set(["resolved", "closed"]);

export function isEffectivelyUnanswered(t: TopicLike): boolean {
  if (t.status === "draft" || FINISHED.has(t.status)) return false;
  return t.replyCount <= 0;
}

// SLA is about getting a response: met once there is a real reply on an
// answered/verified topic, or the topic is resolved/closed.
export function isSlaSettled(t: TopicLike): boolean {
  if (FINISHED.has(t.status)) return true;
  return (t.status === "answered" || t.status === "verified") && t.replyCount > 0;
}
