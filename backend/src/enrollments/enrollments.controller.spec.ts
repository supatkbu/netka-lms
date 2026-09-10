import { EnrollmentsController } from "./enrollments.controller";

describe("EnrollmentsController identity boundary", () => {
  const makeController = () => {
    const service = {
      create: jest.fn((dto) => dto),
      findAllForUser: jest.fn(),
      findAllAssignedBy: jest.fn(),
      updateDueDate: jest.fn(),
    };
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
    }), false);
  });

  it("allows an Admin view-as request to name the explicit target user, without bypassing that employee's locks", () => {
    const { controller, service } = makeController();
    controller.create({ userId: "target-employee", courseId: "course-1", type: "self" } as any, {
      user: { sub: "admin-1", roles: ["admin"] },
    });
    // targetUserId ("target-employee") !== callerId ("admin-1") — admin
    // assigning/enrolling someone else must NOT set bypassLocks.
    expect(service.create).toHaveBeenCalledWith(expect.objectContaining({ userId: "target-employee", type: "self" }), false);
  });

  it("bypasses locks when an Admin enrolls themselves (no on-behalf-of target)", () => {
    const { controller, service } = makeController();
    controller.create({ courseId: "course-1", type: "self" } as any, {
      user: { sub: "admin-1", roles: ["admin"] },
    });
    expect(service.create).toHaveBeenCalledWith(expect.objectContaining({ userId: "admin-1", type: "self" }), true);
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

  it("passes the authenticated manager identity to the due-date authorization boundary", () => {
    const { controller, service } = makeController();
    controller.updateDueDate("enrollment-1", { dueDate: "2026-10-01" }, {
      user: { sub: "manager-1", roles: ["manager"] },
    });
    expect(service.updateDueDate).toHaveBeenCalledWith("enrollment-1", "2026-10-01", "manager-1", false);
  });

  it("marks an authenticated Admin due-date request as an Admin override", () => {
    const { controller, service } = makeController();
    controller.updateDueDate("enrollment-1", { dueDate: "2026-10-01" }, {
      user: { sub: "admin-1", roles: ["admin"] },
    });
    expect(service.updateDueDate).toHaveBeenCalledWith("enrollment-1", "2026-10-01", "admin-1", true);
  });
});