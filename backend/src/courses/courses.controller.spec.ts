import { CoursesController } from "./courses.module";

describe("CoursesController Catalog target context", () => {
  const makeController = () => {
    const service = { list: jest.fn(), getVisibleCourse: jest.fn() };
    return { controller: new CoursesController(service as any), service };
  };

  it("loads an employee Catalog with the authenticated identity", () => {
    const { controller, service } = makeController();
    controller.list(undefined, { user: { sub: "employee-1", roles: ["employee"] } });
    // Second arg is the admin-own-access bypass flag (isAdmin && !requestedUserId)
    // — false here since this caller isn't an admin at all.
    expect(service.list).toHaveBeenCalledWith("employee-1", false);
  });

  it("rejects a non-Admin target-user override", () => {
    const { controller } = makeController();
    expect(() => controller.list("employee-2", { user: { sub: "employee-1", roles: ["employee"] } })).toThrow(
      "ดู Course Catalog ของผู้ใช้อื่นไม่ได้"
    );
  });

  it("uses the selected target for Admin view-as course lists and details", () => {
    const { controller, service } = makeController();
    const req = { user: { sub: "admin-1", roles: ["admin"] } };
    controller.list("employee-2", req);
    controller.get("course-1", "employee-2", req);
    // isAdmin && !requestedUserId is false while impersonating (requestedUserId
    // set to "employee-2") — the admin lock-bypass must not fire here.
    expect(service.list).toHaveBeenCalledWith("employee-2", false);
    expect(service.getVisibleCourse).toHaveBeenCalledWith("course-1", "employee-2", false);
  });

  it.each([undefined, "admin-1"])(
    "bypasses both course locks for an Admin's own catalog view (requested user: %s)",
    (requestedUserId) => {
      const { controller, service } = makeController();
      const req = { user: { sub: "admin-1", roles: ["admin"] } };
      controller.list(requestedUserId, req);
      controller.get("course-1", requestedUserId, req);
      expect(service.list).toHaveBeenCalledWith("admin-1", true);
      expect(service.getVisibleCourse).toHaveBeenCalledWith("course-1", "admin-1", true);
    }
  );
});
