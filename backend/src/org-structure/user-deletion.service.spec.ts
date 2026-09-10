import { BadRequestException, ConflictException } from "@nestjs/common";
import { USER_DELETION_GRACE_MS, UserDeletionService } from "./user-deletion.service";

describe("UserDeletionService", () => {
  const now = new Date("2026-08-28T03:00:00.000Z");

  const makeService = () => {
    const repo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      findOneBy: jest.fn().mockResolvedValue(null),
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => value),
      update: jest.fn().mockResolvedValue({ affected: 0 }),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    } as any;
    const keycloak = {
      getUser: jest.fn().mockResolvedValue({ id: "user-1", username: "user1", enabled: true }),
      getUserRealmRoles: jest.fn().mockResolvedValue(["employee"]),
      listUsersWithRole: jest.fn().mockResolvedValue([]),
      setUserEnabled: jest.fn().mockResolvedValue(undefined),
      logoutUser: jest.fn().mockResolvedValue(undefined),
      deleteUser: jest.fn().mockResolvedValue(undefined),
    } as any;
    const audit = { record: jest.fn().mockResolvedValue(undefined) } as any;
    return { service: new UserDeletionService(repo, keycloak, audit), repo, keycloak, audit };
  };

  it("disables the account, logs out active sessions, and schedules deletion exactly 15 days later", async () => {
    const { service, repo, keycloak, audit } = makeService();

    const result = await service.schedule("user-1", "admin-1", "Admin", "Employee One", now);

    expect(result.status).toBe("pending");
    expect(result.scheduledFor.getTime()).toBe(now.getTime() + USER_DELETION_GRACE_MS);
    expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ wasEnabled: true, attemptCount: 0 }));
    expect(keycloak.setUserEnabled).toHaveBeenCalledWith("user-1", false);
    expect(keycloak.logoutUser).toHaveBeenCalledWith("user-1");
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ newValue: expect.stringContaining("pending_deletion:") }));
  });

  it("never allows an admin to schedule deletion of their own account", async () => {
    const { service, keycloak } = makeService();

    await expect(service.schedule("admin-1", "admin-1", "Admin", "Admin", now)).rejects.toBeInstanceOf(BadRequestException);
    expect(keycloak.getUser).not.toHaveBeenCalled();
  });

  it("never allows deletion of the last enabled admin", async () => {
    const { service, keycloak } = makeService();
    keycloak.getUserRealmRoles.mockResolvedValue(["admin"]);
    keycloak.listUsersWithRole.mockResolvedValue([{ id: "user-1", username: "admin", enabled: true }]);

    await expect(service.schedule("user-1", "admin-2", "Admin Two", "Admin One", now)).rejects.toBeInstanceOf(
      BadRequestException
    );
    expect(keycloak.setUserEnabled).not.toHaveBeenCalled();
  });

  it("rolls back the account and queue when active-session logout fails", async () => {
    const { service, repo, keycloak } = makeService();
    keycloak.logoutUser.mockRejectedValueOnce(new Error("logout unavailable"));

    await expect(service.schedule("user-1", "admin-1", "Admin", "Employee One", now)).rejects.toThrow(
      "logout unavailable"
    );

    expect(keycloak.setUserEnabled).toHaveBeenNthCalledWith(1, "user-1", false);
    expect(keycloak.setUserEnabled).toHaveBeenNthCalledWith(2, "user-1", true);
    expect(repo.delete).toHaveBeenCalledWith({ userId: "user-1" });
  });

  it("cancels a pending deletion and restores the account's original enabled state", async () => {
    const { service, repo, keycloak } = makeService();
    repo.findOneBy.mockResolvedValue({
      userId: "user-1",
      status: "pending",
      wasEnabled: false,
      scheduledFor: new Date(now.getTime() + USER_DELETION_GRACE_MS),
      targetUserDisplayName: "Employee One",
    });

    const result = await service.cancel("user-1", "admin-1", "Admin", "Employee One", now);

    expect(result).toEqual({ userId: "user-1", enabled: false, status: "cancelled" });
    expect(keycloak.setUserEnabled).toHaveBeenCalledWith("user-1", false);
    expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ status: "cancelled", cancelledAt: now }));
  });

  it("claims a due request and hard-deletes only after the grace period", async () => {
    const { service, repo, keycloak, audit } = makeService();
    const due = {
      userId: "user-1",
      status: "pending",
      scheduledFor: now,
      targetUserDisplayName: "Employee One",
    };
    repo.find.mockResolvedValue([due]);
    repo.update
      .mockResolvedValueOnce({ affected: 0 })
      .mockResolvedValueOnce({ affected: 1 })
      .mockResolvedValueOnce({ affected: 1 });

    await expect(service.processDueDeletions(now)).resolves.toBe(1);

    expect(keycloak.deleteUser).toHaveBeenCalledWith("user-1");
    expect(repo.update).toHaveBeenLastCalledWith(
      { userId: "user-1", status: "processing" },
      expect.objectContaining({ status: "completed", completedAt: now })
    );
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ newValue: "deleted" }));
  });

  it("keeps a failed final deletion pending so the next sweep can retry", async () => {
    const { service, repo, keycloak } = makeService();
    repo.find.mockResolvedValue([
      { userId: "user-1", status: "pending", scheduledFor: now, targetUserDisplayName: "Employee One" },
    ]);
    repo.update
      .mockResolvedValueOnce({ affected: 0 })
      .mockResolvedValueOnce({ affected: 1 })
      .mockResolvedValueOnce({ affected: 1 });
    keycloak.deleteUser.mockRejectedValueOnce(new Error("Keycloak unavailable"));

    await expect(service.processDueDeletions(now)).resolves.toBe(0);

    expect(repo.update).toHaveBeenLastCalledWith(
      { userId: "user-1", status: "processing" },
      expect.objectContaining({ status: "pending", lastError: "Keycloak unavailable" })
    );
  });

  it("keeps the request pending when the completion audit cannot be recorded", async () => {
    const { service, repo, keycloak, audit } = makeService();
    repo.find.mockResolvedValue([
      { userId: "user-1", status: "pending", scheduledFor: now, targetUserDisplayName: "Employee One" },
    ]);
    repo.update
      .mockResolvedValueOnce({ affected: 0 })
      .mockResolvedValueOnce({ affected: 1 })
      .mockResolvedValueOnce({ affected: 1 });
    audit.record.mockRejectedValueOnce(new Error("Audit unavailable"));

    await expect(service.processDueDeletions(now)).resolves.toBe(0);

    expect(keycloak.deleteUser).toHaveBeenCalledWith("user-1");
    expect(repo.update).toHaveBeenLastCalledWith(
      { userId: "user-1", status: "processing" },
      expect.objectContaining({ status: "pending", lastError: "Audit unavailable" })
    );
  });

  it("does not allow cancellation after the worker has claimed the request", async () => {
    const { service, repo } = makeService();
    repo.findOneBy.mockResolvedValue({ userId: "user-1", status: "processing" });

    await expect(service.cancel("user-1", "admin-1", undefined, undefined, now)).rejects.toBeInstanceOf(
      ConflictException
    );
  });
});
