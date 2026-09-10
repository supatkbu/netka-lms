import { TrainingSessionsService } from "./training-sessions.service";

describe("TrainingSessionsService admin roster", () => {
  let sessionRepo: any;
  let bookingRepo: any;
  let keycloakAdmin: any;
  let contentService: any;
  let service: TrainingSessionsService;

  beforeEach(() => {
    sessionRepo = { find: jest.fn(), findOneBy: jest.fn() };
    bookingRepo = { find: jest.fn(), findOneBy: jest.fn(), save: jest.fn() };
    keycloakAdmin = { listAllUsers: jest.fn() };
    contentService = { updateLessonProgress: jest.fn().mockResolvedValue({ completed: true }) };
    service = new TrainingSessionsService(sessionRepo, bookingRepo, {} as any, {} as any, keycloakAdmin, contentService);
  });

  it("returns scheduled rounds ordered by start time for the admin landing page", async () => {
    const round = { sessionId: "session-1", capacity: 20, startAt: new Date("2099-09-03T10:00:00.000Z") };
    sessionRepo.find.mockResolvedValue([round]);
    bookingRepo.find.mockResolvedValue([]);

    const result = await service.listScheduledForAdmin("admin-1");

    expect(sessionRepo.find).toHaveBeenCalledWith({ where: { status: "scheduled" }, order: { startAt: "ASC" } });
    expect(result).toEqual([
      expect.objectContaining({ sessionId: "session-1", confirmedCount: 0, waitlistCount: 0, seatsRemaining: 20, myBooking: null }),
    ]);
  });

  it("resolves legacy UUID-only bookings to the current Keycloak display name", async () => {
    bookingRepo.find.mockResolvedValue([
      { bookingId: "booking-1", sessionId: "session-1", userId: "user-uuid", status: "confirmed", bookedAt: new Date() },
    ]);
    keycloakAdmin.listAllUsers.mockResolvedValue([
      { id: "user-uuid", username: "employee.one", firstName: "Employee", lastName: "One" },
    ]);

    const result = await service.listBookings("session-1");

    expect(result[0].userDisplayName).toBe("Employee One");
  });

  it("keeps the stored booking name when the Keycloak directory is unavailable", async () => {
    bookingRepo.find.mockResolvedValue([
      {
        bookingId: "booking-1",
        sessionId: "session-1",
        userId: "user-uuid",
        userDisplayName: "Stored Employee",
        status: "confirmed",
        bookedAt: new Date(),
      },
    ]);
    keycloakAdmin.listAllUsers.mockRejectedValue(new Error("directory unavailable"));

    const result = await service.listBookings("session-1");

    expect(result[0].userDisplayName).toBe("Stored Employee");
  });

  it("marking a booking attended pushes a Lesson completion check for that user/lesson/course", async () => {
    const startedSession = { sessionId: "session-1", lessonId: "lesson-1", courseId: "course-1", startAt: new Date("2020-01-01T00:00:00.000Z") };
    const confirmedBooking = { bookingId: "booking-1", sessionId: "session-1", userId: "user-uuid", status: "confirmed" };
    sessionRepo.findOneBy.mockResolvedValue(startedSession);
    bookingRepo.findOneBy.mockResolvedValue(confirmedBooking);
    bookingRepo.save.mockImplementation((b: any) => Promise.resolve(b));

    await service.markAttendance("session-1", "booking-1", "attended");

    expect(contentService.updateLessonProgress).toHaveBeenCalledWith("user-uuid", "lesson-1", "course-1");
  });

  it("marking a booking no_show does NOT push a Lesson completion check", async () => {
    const startedSession = { sessionId: "session-1", lessonId: "lesson-1", courseId: "course-1", startAt: new Date("2020-01-01T00:00:00.000Z") };
    const confirmedBooking = { bookingId: "booking-1", sessionId: "session-1", userId: "user-uuid", status: "confirmed" };
    sessionRepo.findOneBy.mockResolvedValue(startedSession);
    bookingRepo.findOneBy.mockResolvedValue(confirmedBooking);
    bookingRepo.save.mockImplementation((b: any) => Promise.resolve(b));

    await service.markAttendance("session-1", "booking-1", "no_show");

    expect(contentService.updateLessonProgress).not.toHaveBeenCalled();
  });

  describe("deleteSession", () => {
    // deleteSession runs inside dataSource.transaction(async (manager) => ...)
    // — build a minimal fake DataSource whose transaction() just invokes the
    // callback with a manager.getRepository() that returns the same
    // sessionRepo/bookingRepo fakes this suite already uses everywhere else,
    // plus the createQueryBuilder(...).setLock(...).where(...).getOne() chain
    // deleteSession's pessimistic lock needs.
    let dataSource: any;

    beforeEach(() => {
      sessionRepo.createQueryBuilder = jest.fn();
      sessionRepo.delete = jest.fn().mockResolvedValue(undefined);
      bookingRepo.delete = jest.fn().mockResolvedValue(undefined);
      // getRepository just needs to hand back sessionRepo then bookingRepo,
      // in the same order deleteSession() asks for them — the exact entity
      // class identity doesn't matter to these fakes.
      let call = 0;
      dataSource = { transaction: (fn: any) => fn({ getRepository: () => (call++ === 0 ? sessionRepo : bookingRepo) }) };
      service = new TrainingSessionsService(sessionRepo, bookingRepo, dataSource, {} as any, keycloakAdmin, contentService);
    });

    function mockLockedSession(session: any) {
      sessionRepo.createQueryBuilder.mockReturnValue({
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(session),
      });
    }

    it("deletes an already-cancelled round and its bookings", async () => {
      mockLockedSession({ sessionId: "session-1", status: "cancelled" });

      await service.deleteSession("session-1");

      expect(bookingRepo.delete).toHaveBeenCalledWith({ sessionId: "session-1" });
      expect(sessionRepo.delete).toHaveBeenCalledWith({ sessionId: "session-1" });
    });

    it("refuses to delete a round that hasn't been cancelled yet", async () => {
      mockLockedSession({ sessionId: "session-1", status: "scheduled" });

      await expect(service.deleteSession("session-1")).rejects.toThrow(/ยกเลิกทั้งรอบ/);
      expect(bookingRepo.delete).not.toHaveBeenCalled();
      expect(sessionRepo.delete).not.toHaveBeenCalled();
    });

    it("reports a missing round instead of deleting nothing silently", async () => {
      mockLockedSession(undefined);

      await expect(service.deleteSession("missing-session")).rejects.toThrow(/ไม่พบรอบอบรมนี้/);
    });
  });
});
