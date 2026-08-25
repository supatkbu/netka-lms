import { EnrollmentRequestController } from "./team.controller";

describe("EnrollmentRequestController identity boundary", () => {
  const makeController = () => {
    const service = { createRequest: jest.fn() };
    return { controller: new EnrollmentRequestController(service as any), service };
  };

  it("uses JWT identity and drops client-supplied display identity for employees", () => {
    const { controller, service } = makeController();
    controller.create(
      { userId: "victim", userDisplayName: "ปลอม", courseId: "course-1", reason: "สนใจ" },
      { user: { sub: "employee-1", roles: ["employee"] } }
    );
    expect(service.createRequest).toHaveBeenCalledWith("employee-1", "course-1", "สนใจ");
  });

  it("allows Admin view-as to request for the selected target", () => {
    const { controller, service } = makeController();
    controller.create(
      { userId: "employee-2", courseId: "course-1" },
      { user: { sub: "admin-1", roles: ["admin"] } }
    );
    expect(service.createRequest).toHaveBeenCalledWith("employee-2", "course-1", undefined);
  });
});