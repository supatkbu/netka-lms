import { ForbiddenException } from "@nestjs/common";
import { QuizController } from "./quiz.controller";

describe("QuizController department-restricted exams", () => {
  function fixture(department: string | null, roles: string[] = ["employee"]) {
    let writes = 0;
    const service = {
      getForLearner: jest.fn().mockResolvedValue({ questions: ["q"] }),
      startAttempt: jest.fn().mockImplementation(async () => { writes++; return { draftId: "d1" }; }),
      saveDraftAnswer: jest.fn().mockImplementation(async () => { writes++; return { saved: true }; }),
      abandonDraft: jest.fn().mockImplementation(async () => { writes++; return { abandoned: true }; }),
      submit: jest.fn().mockImplementation(async () => { writes++; return { score: 100 }; }),
    };
    const departments = {
      getUserDepartment: jest.fn().mockResolvedValue(department ? { department } : null),
    };
    const controller = new QuizController(
      service as any,
      { isEnrolled: jest.fn().mockResolvedValue(true) } as any,
      departments as any
    );
    const req = { user: { sub: "u1", roles } };
    const dto = {
      userId: "u1", questionIndex: 0, choiceIndex: 0, answers: [0],
      userDisplayName: "User", courseTitle: "Exam", enrollmentId: "e1",
    };
    return { controller, service, departments, req, dto, writes: () => writes };
  }

  it.each(["Solution", "Sales&Business"])("allows %s employees to take SO and Presales exams", async (department) => {
    for (const courseId of ["157", "158"]) {
      const f = fixture(department);
      await expect(f.controller.start(courseId, f.dto, f.req)).resolves.toEqual({ draftId: "d1" });
      expect(f.writes()).toBe(1);
    }
  });

  it.each(["Marketing", "Project Delivery", null])("denies department %s before creating an attempt", async (department) => {
    const f = fixture(department);
    await expect(f.controller.start("158", f.dto, f.req)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(f.controller.saveDraft("158", f.dto, f.req)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(f.controller.submit("158", f.dto, f.req)).rejects.toBeInstanceOf(ForbiddenException);
    expect(f.writes()).toBe(0);
  });

  it("does not restrict other course quizzes", async () => {
    const f = fixture("Marketing");
    await expect(f.controller.start("153", f.dto, f.req)).resolves.toEqual({ draftId: "d1" });
    expect(f.departments.getUserDepartment).not.toHaveBeenCalled();
  });

  it("keeps admin access for verification and management", async () => {
    const f = fixture(null, ["admin"]);
    await expect(f.controller.start("158", f.dto, f.req)).resolves.toEqual({ draftId: "d1" });
    expect(f.departments.getUserDepartment).not.toHaveBeenCalled();
  });
});
