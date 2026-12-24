import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { QuizService } from "./quiz.service";
import { ContentController } from "../content/content.controller";
import { PDPA_EXAM_COURSE_CODE, clearPdpaExamCourseCache, isPdpaExamCourseCode, isPdpaExamCourseId } from "../common/pdpa-exam-course";

// วิชา "แบบทดสอบ PDPA ประจำปี 2569" (Moodle shortname PDPA-EXAM-2569): สอบครั้งเดียว + ตอบครบทุกข้อ
// วิชาอื่นทุกกรณีต้องเหมือนเดิม

const makeQuestions = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ questionText: `Q${i + 1}`, choices: ["a", "b", "c", "d"], correctIndex: 0, status: "approved" }));

function build(opts: { code?: string | null; maxAttempts?: number; attemptsInWindow?: number; adminResetAt?: Date | null; lastResetAt?: Date | null; timeLimitMinutes?: number; draft?: any }) {
  const quiz = {
    quizId: "q1",
    courseId: "c1",
    status: "published",
    passScore: 80,
    maxAttempts: opts.maxAttempts,
    timeLimitMinutes: opts.timeLimitMinutes,
    keepBestScore: false,
    issuesCertificate: false,
    requireLessonComplete: false,
    examType: "Final Exam",
    questionsPerSet: 0,
    questions: makeQuestions(30),
  };
  const quizRepo = { findOneBy: jest.fn().mockResolvedValue(quiz) };
  const attemptRepo = {
    manager: { transaction: jest.fn(async (work: any) => work({ query: jest.fn().mockResolvedValue([{ locked: true }]) })) },
    count: jest.fn().mockResolvedValue(opts.attemptsInWindow ?? 0),
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
    save: jest.fn().mockResolvedValue({ quizAttemptId: "att-1" }),
  };
  const draftRepo = {
    findOneBy: jest.fn().mockResolvedValue(opts.draft ?? null),
    save: jest.fn().mockResolvedValue({ draftId: "d1" }),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  const enrollments = {
    markPassed: jest.fn(),
    markQuizFailed: jest.fn().mockResolvedValue(undefined),
    findAllForUser: jest.fn().mockResolvedValue([{ enrollmentId: "e1", userId: "u1", courseId: "c1", status: "in-progress", userDisplayName: "U" }]),
  };
  const content = {
    getLastResetAt: jest.fn().mockResolvedValue(opts.lastResetAt ?? null),
    getLastAdminResetAt: jest.fn().mockResolvedValue(opts.adminResetAt ?? null),
  };
  const courses = {
    get: jest.fn().mockResolvedValue(opts.code === null ? null : { courseId: "c1", code: opts.code ?? "NDPP100", title: "T" }),
  };
  const svc = new QuizService(
    quizRepo as any,
    attemptRepo as any,
    draftRepo as any,
    { findOneBy: jest.fn().mockResolvedValue(null) } as any, // setAssignmentRepo (worktree ต้องใช้ findOneBy)
    {} as any, // managerEvalRepo (มีเฉพาะ worktree)
    enrollments as any,
    {} as any,
    content as any,
    courses as any,
    {} as any,
    {} as any,
    {} as any
  );
  return { svc, quiz, attemptRepo, draftRepo, content, courses, enrollments };
}

const allAnswers = (n = 30, v = 1) => Array.from({ length: n }, () => v);
const activeDraft = () => ({
  draftId: "d1", userId: "u1", courseId: "c1", startedAt: new Date(),
  questionOrder: Array.from({ length: 30 }, (_, i) => i),
  presentedQuestions: Array.from({ length: 30 }, () => ({ choiceOrder: [0, 1, 2, 3] })), answers: {},
});
const submitParams = (answers: number[]) => ({
  userId: "u1",
  userDisplayName: "U",
  courseId: "c1",
  courseTitle: "T",
  enrollmentId: "e1",
  answers,
  presentedIndices: Array.from({ length: 30 }, (_, i) => i),
});

beforeEach(() => clearPdpaExamCourseCache());

describe("pdpa-exam-course identifier", () => {
  it("เทียบ shortname ตรงตัวเท่านั้น fail-closed", async () => {
    expect(isPdpaExamCourseCode(PDPA_EXAM_COURSE_CODE)).toBe(true);
    for (const v of [undefined, null, "", "pdpa-exam-2569", " PDPA-EXAM-2569", "PDPA", 139, {}]) expect(isPdpaExamCourseCode(v)).toBe(false);
    expect(await isPdpaExamCourseId({ get: async () => ({ code: "PDPA-EXAM-2569" }) }, "139")).toBe(true);
    expect(await isPdpaExamCourseId({ get: async () => null }, "140")).toBe(false);
    expect(await isPdpaExamCourseId({ get: async () => { throw new Error("moodle down"); } }, "141")).toBe(false);
    expect(await isPdpaExamCourseId(null, "142")).toBe(false);
  });
});

describe("QuizService — PDPA one-time exam", () => {
  it("enforces one attempt for renamed PDPA-EXAM while recognizing legacy code", async () => {
    expect(PDPA_EXAM_COURSE_CODE).toBe("PDPA-EXAM");
    expect(isPdpaExamCourseCode("PDPA-EXAM-2569")).toBe(true);
    expect(isPdpaExamCourseCode("PDPA-EXAM-NEW")).toBe(false);
    const { svc, attemptRepo } = build({ code: "PDPA-EXAM", attemptsInWindow: 1 });
    await expect(svc.submit(submitParams(allAnswers()))).rejects.toThrow("สอบได้ครั้งเดียวเท่านั้น");
    expect(attemptRepo.save).not.toHaveBeenCalled();
  });
  it("rejects submission without a server-created draft", async () => {
    const { svc, attemptRepo } = build({ code: PDPA_EXAM_COURSE_CODE });
    await expect(svc.submit(submitParams(allAnswers()))).rejects.toThrow("ต้องเริ่มทำแบบทดสอบก่อน");
    expect(attemptRepo.save).not.toHaveBeenCalled();
  });
  it("rejects a forged subset even when that subset is fully answered", async () => {
    const { svc, attemptRepo } = build({ code: PDPA_EXAM_COURSE_CODE, draft: activeDraft() });
    await expect(svc.submit({ ...submitParams(allAnswers()), presentedIndices: [0] })).rejects.toThrow("ชุดคำถามไม่ตรง");
    expect(attemptRepo.save).not.toHaveBeenCalled();
  });
  it("checks the second concurrent submission only after the first commits", async () => {
    const { svc, attemptRepo } = build({ code: PDPA_EXAM_COURSE_CODE, draft: activeDraft() });
    let tail = Promise.resolve();
    const query = jest.fn().mockResolvedValue([{ locked: true }]);
    attemptRepo.manager.transaction.mockImplementation((work: any) => {
      const result = tail.then(() => work({ query }));
      tail = result.catch(() => undefined);
      return result;
    });
    let used = 0;
    attemptRepo.count.mockImplementation(async () => used);
    attemptRepo.save.mockImplementation(async () => { used++; return { quizAttemptId: "att-1" }; });
    const results = await Promise.allSettled([svc.submit(submitParams(allAnswers())), svc.submit(submitParams(allAnswers()))]);
    expect(results.map(r => r.status)).toEqual(["fulfilled", "rejected"]);
    expect(attemptRepo.save).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("pg_try_advisory_xact_lock"), ["pdpa-submit:c1", "u1"]);
  });
  it("ignores post-deadline submitted answers and blocks post-deadline autosave", async () => {
    const draft = { ...activeDraft(), startedAt: new Date(Date.now() - 46 * 60000) };
    const { svc, attemptRepo } = build({ code: PDPA_EXAM_COURSE_CODE, timeLimitMinutes: 45, draft });
    const result = await svc.submit(submitParams(Array(30).fill(0)));
    expect(result.score).toBe(0);
    expect(attemptRepo.save).toHaveBeenCalledTimes(1);
    await expect(svc.saveDraftAnswer("c1", "u1", 0, 0)).rejects.toThrow("หมดเวลาทำแบบทดสอบ");
  });
  it("PDPA: สอบแล้ว 1 ครั้ง ส่งซ้ำไม่ได้ แม้ quizzes.maxAttempts ไม่ได้ตั้ง", async () => {
    const { svc, attemptRepo } = build({ code: PDPA_EXAM_COURSE_CODE, attemptsInWindow: 1 });
    await expect(svc.submit(submitParams(allAnswers()))).rejects.toThrow("สอบได้ครั้งเดียวเท่านั้น");
    expect(attemptRepo.save).not.toHaveBeenCalled();
  });

  it("PDPA: การรีเซ็ตของผู้เรียนไม่ล้างการนับ (ใช้ขอบเขต admin reset ไม่ใช่ lastResetAt)", async () => {
    const { svc, content } = build({ code: PDPA_EXAM_COURSE_CODE, lastResetAt: new Date(), adminResetAt: null });
    await svc.getAttemptsUsedSinceReset("u1", "c1");
    expect(content.getLastAdminResetAt).toHaveBeenCalledWith("u1", "c1");
    expect(content.getLastResetAt).not.toHaveBeenCalled();
  });

  it("PDPA: ตอบไม่ครบ = ส่งไม่ได้ พร้อมข้อความไทยชัดเจน ไม่บันทึก attempt", async () => {
    const { svc, attemptRepo } = build({ code: PDPA_EXAM_COURSE_CODE });
    (svc as any).draftRepo.findOneBy.mockResolvedValue(activeDraft());
    const answers = allAnswers();
    answers[4] = -1;
    answers[29] = -1;
    const err = await svc.submit(submitParams(answers)).catch((e) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect(err.message).toBe("ต้องตอบให้ครบทุกข้อก่อนส่งแบบทดสอบ (ตอบแล้ว 28/30 ข้อ)");
    expect(attemptRepo.save).not.toHaveBeenCalled();
  });

  it("PDPA: ตอบครบ 30 ข้อ = ส่งได้ และบันทึก attempt เพียง 1 แถว", async () => {
    const { svc, attemptRepo, draftRepo } = build({ code: PDPA_EXAM_COURSE_CODE });
    draftRepo.findOneBy.mockResolvedValue(activeDraft());
    const res = await svc.submit(submitParams(allAnswers()));
    expect(res.quizAttemptId).toBe("att-1");
    expect(attemptRepo.save).toHaveBeenCalledTimes(1);
    expect(draftRepo.delete).toHaveBeenCalled();
  });

  it("PDPA: สอบแล้วเปิดข้อสอบอีกไม่สร้าง draft ใหม่และไม่ส่งคำถามกลับ", async () => {
    const { svc, draftRepo } = build({ code: PDPA_EXAM_COURSE_CODE, attemptsInWindow: 1 });
    const res: any = await svc.startAttempt("c1", "u1");
    expect(res.questions).toEqual([]);
    expect(res.maxAttempts).toBe(1);
    expect(res.attemptsUsed).toBe(1);
    expect(draftRepo.save).not.toHaveBeenCalled();
  });

  it("PDPA: ยังไม่เคยสอบ เปิดข้อสอบสร้าง draft ปกติ (1 แถว)", async () => {
    const { svc, draftRepo } = build({ code: PDPA_EXAM_COURSE_CODE, attemptsInWindow: 0 });
    const res: any = await svc.startAttempt("c1", "u1");
    expect(res.questions.length).toBeGreaterThan(0);
    expect(draftRepo.save).toHaveBeenCalledTimes(1);
  });
});

describe("QuizService — วิชาอื่นเหมือนเดิมทุกกรณี", () => {
  it("วิชาอื่นไม่มี maxAttempts: สอบซ้ำได้, ตอบไม่ครบส่งได้ (ไม่ถูกจำกัดเพิ่ม)", async () => {
    const { svc, attemptRepo } = build({ code: "NDPP100", attemptsInWindow: 5 });
    const answers = allAnswers();
    answers[0] = -1;
    const res = await svc.submit(submitParams(answers));
    expect(res.quizAttemptId).toBe("att-1");
    expect(attemptRepo.save).toHaveBeenCalledTimes(1);
  });

  it("วิชาอื่นที่มี maxAttempts: ยังใช้ข้อความและเกณฑ์เดิม", async () => {
    const { svc } = build({ code: "NDPP100", maxAttempts: 3, attemptsInWindow: 3 });
    await expect(svc.submit(submitParams(allAnswers()))).rejects.toThrow("ใช้สิทธิ์ทำแบบทดสอบครบ 3 ครั้งแล้วสำหรับรายวิชานี้");
    const ok = build({ code: "NDPP100", maxAttempts: 3, attemptsInWindow: 2 });
    await expect(ok.svc.submit(submitParams(allAnswers()))).resolves.toBeDefined();
  });

  it("วิชาอื่น: การนับยังอิง lastResetAt เดิม และไม่เรียก getLastAdminResetAt", async () => {
    const { svc, content } = build({ code: "NDPP100", lastResetAt: new Date("2026-01-01") });
    await svc.getAttemptsUsedSinceReset("u1", "c1");
    expect(content.getLastResetAt).toHaveBeenCalledWith("u1", "c1");
    expect(content.getLastAdminResetAt).not.toHaveBeenCalled();
  });

  it("วิชาอื่น: เปิดข้อสอบหลังเคยสอบยังสร้าง draft เหมือนเดิม", async () => {
    const { svc, draftRepo } = build({ code: "NDPP100", attemptsInWindow: 2 });
    const res: any = await svc.startAttempt("c1", "u1");
    expect(res.questions.length).toBeGreaterThan(0);
    expect(draftRepo.save).toHaveBeenCalledTimes(1);
  });

  it("ข้อมูลวิชาว่าง/ดึงไม่ได้ = ไม่ใช่ PDPA (พฤติกรรมเดิม)", async () => {
    const { svc, attemptRepo } = build({ code: null, attemptsInWindow: 4 });
    const answers = allAnswers();
    answers[1] = -1;
    await expect(svc.submit(submitParams(answers))).resolves.toBeDefined();
    expect(attemptRepo.save).toHaveBeenCalledTimes(1);
  });
});

describe("ContentController#resetChapterProgress — วิชา PDPA", () => {
  const make = (isPdpa: boolean) => {
    const service: any = {
      isPdpaExamCourse: jest.fn().mockResolvedValue(isPdpa),
      getSelfServiceResetGate: jest.fn().mockResolvedValue({ canSelfReset: true, selfResetsUsed: 0, limit: 3 }),
      resetChapterProgressAndLog: jest.fn().mockResolvedValue(undefined),
    };
    const enrollments: any = { resetToInProgress: jest.fn().mockResolvedValue(undefined) };
    const ctrl = Object.create(ContentController.prototype) as any;
    ctrl.service = service;
    ctrl.enrollments = enrollments;
    return { ctrl, service, enrollments };
  };
  const learnerReq = { user: { sub: "u1", roles: ["employee"] } };
  const adminReq = { user: { sub: "admin1", roles: ["admin"] } };

  it("ผู้เรียนรีเซ็ตเองวิชา PDPA = ถูกปฏิเสธ ไม่ล้างข้อมูล", async () => {
    const { ctrl, service } = make(true);
    await expect(ctrl.resetChapterProgress({ userId: "u1", courseId: "c1" }, learnerReq)).rejects.toBeInstanceOf(ForbiddenException);
    expect(service.resetChapterProgressAndLog).not.toHaveBeenCalled();
  });

  it("admin รีเซ็ตให้ผู้เรียนวิชา PDPA ยังทำได้ (กรณีฉุกเฉิน)", async () => {
    const { ctrl, service } = make(true);
    await expect(ctrl.resetChapterProgress({ userId: "u1", courseId: "c1" }, adminReq)).resolves.toMatchObject({ reset: true, reason: "manual_admin" });
    expect(service.resetChapterProgressAndLog).toHaveBeenCalledWith("u1", "c1", "manual_admin");
  });

  it("วิชาอื่น: ผู้เรียนรีเซ็ตเองได้เหมือนเดิม", async () => {
    const { ctrl, service } = make(false);
    await expect(ctrl.resetChapterProgress({ userId: "u1", courseId: "c1" }, learnerReq)).resolves.toMatchObject({ reset: true, reason: "self_service" });
    expect(service.resetChapterProgressAndLog).toHaveBeenCalledWith("u1", "c1", "self_service");
  });
});

describe("QuizService — PDPA หมดเวลา 45 นาที (นาฬิกา server, สอบครั้งเดียวจริง)", () => {
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60000);
  const draftOf = (startedMinutesAgo: number, picked: Record<number, number>) => ({
    draftId: "d1",
    userId: "u1",
    courseId: "c1",
    startedAt: minutesAgo(startedMinutesAgo),
    questionOrder: Array.from({ length: 30 }, (_, i) => i),
    presentedQuestions: Array.from({ length: 30 }, () => ({ choiceOrder: [0, 1, 2, 3] })),
    answers: picked,
  });

  it("ส่งหลังหมดเวลา (แม้เกิน grace) ด้วยคำตอบไม่ครบ = รับ บันทึก attempt เดียว ข้อว่างนับผิด ไม่ลบ draft แล้วให้เริ่มใหม่", async () => {
    const { svc, attemptRepo, draftRepo } = build({ code: PDPA_EXAM_COURSE_CODE, timeLimitMinutes: 45, draft: draftOf(60, { 0: 0, 1: 0 }) });
    const answers = Array.from({ length: 30 }, () => -1);
    answers[0] = 0;
    answers[1] = 0; // 2 ข้อถูก (correctIndex = 0) อีก 28 ข้อว่าง
    const res = await svc.submit(submitParams(answers));
    expect(res.score).toBe(7); // 2/30 = 6.67 -> 7
    expect(attemptRepo.save).toHaveBeenCalledTimes(1);
    expect(attemptRepo.save.mock.calls[0][0]).toMatchObject({ passed: false, score: 7 });
    expect(draftRepo.delete).toHaveBeenCalledTimes(1); // ลบหลังบันทึก attempt เท่านั้น (ปิด draft)
  });

  it("ส่งอัตโนมัติพอดีหมดเวลาด้วยคำตอบไม่ครบ = รับได้ (ยกเว้นกฎตอบครบเฉพาะหมดเวลา)", async () => {
    const { svc, attemptRepo } = build({ code: PDPA_EXAM_COURSE_CODE, timeLimitMinutes: 45, draft: draftOf(45.2, {}) });
    const answers = Array.from({ length: 30 }, () => -1);
    await expect(svc.submit(submitParams(answers))).resolves.toBeDefined();
    expect(attemptRepo.save).toHaveBeenCalledTimes(1);
  });

  it("ตอบไม่ครบก่อนหมดเวลา = ยังส่งไม่ได้", async () => {
    const { svc, attemptRepo } = build({ code: PDPA_EXAM_COURSE_CODE, timeLimitMinutes: 45, draft: draftOf(10, {}) });
    const answers = Array.from({ length: 30 }, () => 0);
    answers[3] = -1;
    await expect(svc.submit(submitParams(answers))).rejects.toThrow("ต้องตอบให้ครบทุกข้อก่อนส่งแบบทดสอบ");
    expect(attemptRepo.save).not.toHaveBeenCalled();
  });

  it("ไม่ส่งเลยแล้วกลับมา (เกินเวลา+grace): start ปิด draft เป็น attempt เดียวจากคำตอบที่ autosave ไว้ แล้วเริ่มใหม่ไม่ได้", async () => {
    // เลือกข้อ 1 และ 2 (display 0,1) เป็นตัวเลือก 0 = ถูก
    const draft = draftOf(50, { 0: 0, 1: 0 });
    const { svc, attemptRepo, draftRepo } = build({ code: PDPA_EXAM_COURSE_CODE, timeLimitMinutes: 45, draft });
    attemptRepo.count.mockResolvedValueOnce(0).mockResolvedValue(1); // ก่อนปิด 0, หลังปิด 1
    const res: any = await svc.startAttempt("c1", "u1");
    expect(attemptRepo.save).toHaveBeenCalledTimes(1);
    expect(attemptRepo.save.mock.calls[0][0]).toMatchObject({ score: 7, passed: false });
    expect(res.questions).toEqual([]); // ไม่ส่งข้อสอบกลับ
    expect(res.attemptsUsed).toBe(1);
    expect(draftRepo.save).not.toHaveBeenCalled(); // ไม่สร้าง draft ใหม่
  });

  it("draft ยังไม่เกินเวลา+grace: ไม่ปิดอัตโนมัติ และส่งเวลาที่เหลือจริงให้ client (ไม่นับถอยหลังใหม่เต็ม 45 นาที)", async () => {
    const draft = draftOf(30, {});
    const { svc, attemptRepo } = build({ code: PDPA_EXAM_COURSE_CODE, timeLimitMinutes: 45, draft });
    const res: any = await svc.startAttempt("c1", "u1");
    expect(attemptRepo.save).not.toHaveBeenCalled();
    expect(res.timeLimitMinutes).toBeGreaterThan(14);
    expect(res.timeLimitMinutes).toBeLessThan(15.1);
  });

  it("ปิดหน้าต่าง (abandon) วิชา PDPA ไม่ลบ draft; วิชาอื่นลบเหมือนเดิม", async () => {
    const a = build({ code: PDPA_EXAM_COURSE_CODE });
    await a.svc.abandonDraft("c1", "u1");
    expect(a.draftRepo.delete).not.toHaveBeenCalled();
    clearPdpaExamCourseCache(); // cache เป็นรายวิชา (courseId เดียวกันในเทสต์นี้)
    const b = build({ code: "NDPP100" });
    await b.svc.abandonDraft("c1", "u1");
    expect(b.draftRepo.delete).toHaveBeenCalledWith({ userId: "u1", courseId: "c1" });
  });

  it("วิชาอื่น: เกินเวลา+grace ยังลบ draft และ error 'หมดเวลา' เหมือนเดิม; ไม่ปิด draft อัตโนมัติ", async () => {
    const { svc, attemptRepo, draftRepo } = build({ code: "NDPP100", timeLimitMinutes: 45, draft: draftOf(60, {}) });
    await expect(svc.submit(submitParams(allAnswers()))).rejects.toThrow("หมดเวลาทำแบบทดสอบ กรุณาเริ่มทำใหม่");
    expect(draftRepo.delete).toHaveBeenCalledTimes(1);
    expect(attemptRepo.save).not.toHaveBeenCalled();
    clearPdpaExamCourseCache();
    const o = build({ code: "NDPP100", timeLimitMinutes: 45, draft: draftOf(60, {}) });
    const res: any = await o.svc.startAttempt("c1", "u1");
    expect(o.attemptRepo.save).not.toHaveBeenCalled();
    expect(res.timeLimitMinutes).toBe(45);
  });
});
