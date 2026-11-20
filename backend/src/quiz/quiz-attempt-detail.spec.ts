import { QuizService } from "./quiz.service";

describe("Quiz attempt detail: tab switches", () => {
  it.each([0, 1, 5, null, undefined])("returns the saved count %s, preserving missing data as null", async (count) => {
    const attempt = { quizAttemptId: "a1", userId: "u1", courseId: "139", score: 80, passed: true, attemptedAt: new Date(), tabSwitchCount: count, answerDetail: null };
    const attemptRepo = { findOneBy: jest.fn().mockResolvedValue(attempt) };
    const result = await QuizService.prototype.getAttemptDetail.call({ attemptRepo }, "a1");
    expect(attemptRepo.findOneBy).toHaveBeenCalledWith({ quizAttemptId: "a1" });
    expect(result.tabSwitchCount).toBe(count ?? null);
    expect(result.detailAvailable).toBe(false);
  });
});
