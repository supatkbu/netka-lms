import { EnrollmentsController } from "./enrollments.controller";

describe("EnrollmentsController identity boundary", () => {
  const makeController = () => {
    const service = { create: jest.fn((dto) => dto), findAllForUser: jest.fn(), findAllAssignedBy: jest.fn() };
    return { controller: new EnrollmentsController(service as any), service };
  };

  it("ignores a learner-supplied target identity and assignment fields", () => {
    const { controller, service } = makeController();
    controller.create({
      userId: "victim",
      userDisplayName: "ปลอม",
      courseId: "course-1",
      type: "assigned",
      assignedBy: "attacker",
      dueDate: "2099-01-01",
    } as any, { user: { sub: "learner-1", roles: ["employee"] } });

    expect(service.create).toHaveBeenCalledWith(expect.objectContaining({
      userId: "learner-1", courseId: "course-1", type: "self",
      assignedBy: undefined, dueDate: undefined,
    }));
  });

  it("allows an Admin view-as request to name the explicit target user", () => {
    const { controller, service } = makeController();
    controller.create({ userId: "target-employee", courseId: "course-1", type: "self" } as any, {
      user: { sub: "admin-1", roles: ["admin"] },
    });
    expect(service.create).toHaveBeenCalledWith(expect.objectContaining({ userId: "target-employee", type: "self" }));
  });

  it("uses the authenticated learner when the list query omits userId", () => {
    const { controller, service } = makeController();
    controller.find(undefined, undefined, { user: { sub: "learner-1", roles: ["employee"] } });
    expect(service.findAllForUser).toHaveBeenCalledWith("learner-1");
  });

  it("rejects reading another learner's enrollments", () => {
    const { controller } = makeController();
    expect(() => controller.find("victim", undefined, { user: { sub: "learner-1", roles: ["employee"] } })).toThrow(
      "ดูรายการลงทะเบียนของผู้อื่นไม่ได้"
    );
  });
});