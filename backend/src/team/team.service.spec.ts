import { TeamService } from "./team.service";

describe("TeamService employee preview candidates", () => {
  it("uses the real employee realm role instead of every Keycloak account", async () => {
    const membershipRepo = { find: jest.fn().mockResolvedValue([{ userId: "employee-1", position: "Analyst" }]) };
    const departments = {
      listAllUserDepartments: jest.fn().mockResolvedValue([{ userId: "employee-1", position: "Senior Analyst" }]),
    };
    const keycloakAdmin = {
      listUsersWithRole: jest.fn().mockResolvedValue([
        { id: "employee-1", username: "employee.one", firstName: "Employee", lastName: "One" },
      ]),
      listAllUsers: jest.fn(),
    };
    const service = new TeamService(
      membershipRepo as any, {} as any, {} as any, {} as any, {} as any, {} as any,
      keycloakAdmin as any, {} as any, departments as any, {} as any, {} as any
    );

    await expect(service.listEmployees()).resolves.toEqual([
      { userId: "employee-1", userDisplayName: "Employee One", position: "Senior Analyst" },
    ]);
    expect(keycloakAdmin.listUsersWithRole).toHaveBeenCalledWith("employee");
    expect(keycloakAdmin.listAllUsers).not.toHaveBeenCalled();
  });
});