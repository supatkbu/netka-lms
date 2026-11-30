import { ForbiddenException } from "@nestjs/common";
import { QuizController } from "./quiz.controller";

describe("QuizController course-specific admin-only lock", () => {
  const previous = process.env.QUIZ_ADMIN_ONLY_COURSE_IDS;
  beforeEach(() => { process.env.QUIZ_ADMIN_ONLY_COURSE_IDS = "153"; });
  afterAll(() => {
    if (previous === undefined) delete process.env.QUIZ_ADMIN_ONLY_COURSE_IDS;
    else process.env.QUIZ_ADMIN_ONLY_COURSE_IDS = previous;
  });
  function fixture(roles: string[] = ["employee"]) {
    let writes = 0;
    const service = {
      getForLearner: async () => ({ questions: ["question"] }),
      startAttempt: async () => { writes++; return { draftId: "test" }; },
      saveDraftAnswer: async () => { writes++; return { saved: true }; },
      abandonDraft: async () => { writes++; return { abandoned: true }; },
      submit: async () => { writes++; return { score: 100 }; },
    };
    const controller = new QuizController(
      service as any,
      { isEnrolled: async () => true } as any,
      { getUserDepartment: async () => ({ department: "Solution" }) } as any
    );
    const req = { user: { sub: "u", roles } };
    const dto = { userId: "u", questionIndex: 0, choiceIndex: 0, answers: [0], userDisplayName: "U", courseTitle: "T", enrollmentId: "e" };
    return { controller, req, dto, writes: () => writes };
  }
  const actions = [
    (f: ReturnType<typeof fixture>, id: string) => f.controller.getForLearner(id, "u", f.req),
    (f: ReturnType<typeof fixture>, id: string) => f.controller.getForLearner(id, undefined, f.req),
    (f: ReturnType<typeof fixture>, id: string) => f.controller.start(id, f.dto, f.req),
    (f: ReturnType<typeof fixture>, id: string) => f.controller.saveDraft(id, f.dto, f.req),
    (f: ReturnType<typeof fixture>, id: string) => f.controller.abandon(id, f.dto, f.req),
    (f: ReturnType<typeof fixture>, id: string) => f.controller.submit(id, f.dto, f.req),
  ];
  it.each([[], ["employee"], ["manager"], ["executive"], ["superadmin"]].map(roles => ({roles})))("denies non-admin roles $roles before reading questions or writing attempts", async ({ roles }) => {
    const f = fixture(roles);
    for (const action of actions) await expect(action(f, "153")).rejects.toBeInstanceOf(ForbiddenException);
    expect(f.writes()).toBe(0);
  });
  it("lets an authenticated admin use every exam route", async () => {
    const f = fixture(["employee", "admin"]);
    for (const action of actions) expect(await action(f, "153")).toBeDefined();
    expect(f.writes()).toBe(4);
  });
  it("does not lock another course or change existing enrollment rules", async () => {
    const f = fixture();
    for (const action of actions) expect(await action(f, "154")).toBeDefined();
    await expect(f.controller.start("154", f.dto, {user:{sub:"other",roles:[]}})).rejects.toBeInstanceOf(ForbiddenException);
  });
  it("can be unlocked by removing only the configured course ID", async () => {
    process.env.QUIZ_ADMIN_ONLY_COURSE_IDS = "";
    const f = fixture();
    expect(await f.controller.start("153", f.dto, f.req)).toEqual({draftId:"test"});
  });
});
