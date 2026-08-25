import { EntityNotFoundError } from "typeorm";
import { Logger } from "@nestjs/common";
import { AllExceptionsFilter } from "./all-exceptions.filter";

describe("AllExceptionsFilter entity mapping", () => {
  it("maps TypeORM EntityNotFoundError to HTTP 404 instead of 500", () => {
    const response = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const host = { switchToHttp: () => ({ getRequest: () => ({ method: "GET", url: "/missing", requestId: "req-404" }), getResponse: () => response }) } as any;
    const errorSpy = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    new AllExceptionsFilter().catch(new EntityNotFoundError("Course", { courseId: "missing" }), host);
    expect(response.status).toHaveBeenCalledWith(404);
    expect(response.json).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404, requestId: "req-404" }));
    errorSpy.mockRestore();
  });
});
