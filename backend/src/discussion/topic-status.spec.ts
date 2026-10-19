import { isEffectivelyUnanswered, isSlaSettled } from "./topic-status";

const t = (status: string, replyCount: number) => ({ status, replyCount }) as any;

describe("topic-status", () => {
  it("treats a topic with zero replies as unanswered even when its status says answered", () => {
    expect(isEffectivelyUnanswered(t("unanswered", 0))).toBe(true);
    expect(isEffectivelyUnanswered(t("answered", 0))).toBe(true);
    expect(isEffectivelyUnanswered(t("answered", 2))).toBe(false);
  });

  it("does not count drafts or finished topics as unanswered", () => {
    for (const s of ["draft", "resolved", "closed"]) expect(isEffectivelyUnanswered(t(s, 0))).toBe(false);
  });

  it("SLA is settled by a real answer or by closing, not by an 'answered' label with no replies", () => {
    expect(isSlaSettled(t("answered", 1))).toBe(true);
    expect(isSlaSettled(t("verified", 3))).toBe(true);
    expect(isSlaSettled(t("answered", 0))).toBe(false);
    expect(isSlaSettled(t("resolved", 0))).toBe(true);
    expect(isSlaSettled(t("closed", 0))).toBe(true);
    expect(isSlaSettled(t("unanswered", 0))).toBe(false);
  });
});
