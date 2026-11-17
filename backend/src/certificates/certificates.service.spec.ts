import { BadRequestException, NotFoundException } from "@nestjs/common";
import { CertificatesService } from "./certificates.service";

// Confirmed engineering decision (2026-08-26): a learner passing no longer
// issues a real Certificate on the spot — it records a pending
// CertificateApproval instead, and only CertificatesService.approve()
// (admin-only, enforced at the controller — see certificates.controller.spec.ts)
// actually calls issue(). These tests lock in that contract directly against
// the service, independent of which caller (QuizService/PracticalService)
// triggers it.
describe("CertificatesService — admin-approval-gated certificate issuance", () => {
  let repo: any;
  let approvalRepo: any;
  let courses: any;
  let service: CertificatesService;

  beforeEach(() => {
    repo = {
      findOneBy: jest.fn(),
      find: jest.fn(),
      update: jest.fn(),
      create: jest.fn((x: any) => x),
      save: jest.fn((x: any) => Promise.resolve({ certificateId: "new-cert-id", ...x })),
      createQueryBuilder: jest.fn(() => ({
        where: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(null),
      })),
    };
    approvalRepo = {
      findOneBy: jest.fn(),
      find: jest.fn(),
      update: jest.fn(),
      create: jest.fn((x: any) => x),
      save: jest.fn((x: any) => Promise.resolve({ approvalId: x.approvalId ?? "approval-1", ...x })),
    };
    courses = { listAll: jest.fn().mockResolvedValue([]) };
    service = new CertificatesService(repo, approvalRepo, courses);
  });

  describe("recordPendingApproval", () => {
    it("queues a pending approval row instead of issuing a real certificate", async () => {
      repo.findOneBy.mockResolvedValue(null); // no existing issued cert
      approvalRepo.findOneBy.mockResolvedValue(null); // no existing pending approval

      const result = await service.recordPendingApproval("user-1", "User One", "course-1", "Course One");

      expect(approvalRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "user-1",
          userDisplayName: "User One",
          courseId: "course-1",
          courseTitle: "Course One",
          status: "pending",
        })
      );
      expect(result.status).toBe("pending");
      // The real certificates table must never be touched by this path.
      expect(repo.save).not.toHaveBeenCalled();
      expect(repo.create).not.toHaveBeenCalled();
    });

    it("is idempotent — a second pass while one is already pending doesn't create a duplicate row", async () => {
      repo.findOneBy.mockResolvedValue(null);
      const existingPending = { approvalId: "approval-existing", status: "pending" };
      approvalRepo.findOneBy.mockResolvedValue(existingPending);

      const result = await service.recordPendingApproval("user-1", "User One", "course-1", "Course One");

      expect(result).toBe(existingPending);
      expect(approvalRepo.save).not.toHaveBeenCalled();
    });
  });

  describe("listPendingApprovals (central admin queue)", () => {
    it("returns only pending rows, oldest eligibility first", async () => {
      const rows = [{ approvalId: "a1", status: "pending" }, { approvalId: "a2", status: "pending" }];
      approvalRepo.find.mockResolvedValue(rows);

      const result = await service.listPendingApprovals();

      expect(result).toBe(rows);
      expect(approvalRepo.find).toHaveBeenCalledWith({ where: { status: "pending" }, order: { eligibleAt: "ASC" } });
    });
  });

  describe("hasPendingOrIssued", () => {
    it("is true when a real, non-revoked certificate already exists", async () => {
      repo.findOneBy.mockResolvedValue({ certificateId: "cert-1" });
      approvalRepo.findOneBy.mockResolvedValue(null);
      await expect(service.hasPendingOrIssued("user-1", "course-1")).resolves.toBe(true);
    });

    it("is true when a pending approval already exists", async () => {
      repo.findOneBy.mockResolvedValue(null);
      approvalRepo.findOneBy.mockResolvedValue({ approvalId: "approval-1", status: "pending" });
      await expect(service.hasPendingOrIssued("user-1", "course-1")).resolves.toBe(true);
    });

    it("is false when neither exists", async () => {
      repo.findOneBy.mockResolvedValue(null);
      approvalRepo.findOneBy.mockResolvedValue(null);
      await expect(service.hasPendingOrIssued("user-1", "course-1")).resolves.toBe(false);
    });
  });

  describe("approve", () => {
    it("issues a real certificate via the existing issue() path and marks the approval consumed", async () => {
      const approval = {
        approvalId: "approval-1",
        userId: "user-1",
        userDisplayName: "User One",
        courseId: "course-1",
        courseTitle: "Course One",
        status: "pending",
      };
      approvalRepo.findOneBy.mockResolvedValue(approval);

      const cert = await service.approve("approval-1", "admin-1");

      expect(cert.certificateId).toBe("new-cert-id");
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ userId: "user-1", courseId: "course-1", courseTitle: "Course One" })
      );
      expect(approvalRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "approved",
          approvedBy: "admin-1",
          certificateId: "new-cert-id",
        })
      );
    });

    it("throws NotFoundException for an approval id that doesn't exist", async () => {
      approvalRepo.findOneBy.mockResolvedValue(null);
      await expect(service.approve("missing", "admin-1")).rejects.toThrow(NotFoundException);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it("refuses to re-approve an already-approved or revoked item", async () => {
      approvalRepo.findOneBy.mockResolvedValue({ approvalId: "approval-1", status: "approved" });
      await expect(service.approve("approval-1", "admin-1")).rejects.toThrow(BadRequestException);
      expect(repo.save).not.toHaveBeenCalled();
    });
  });

  describe("revokeForCourseReset", () => {
    it("clears both an already-issued certificate and a still-pending approval for the same course reset", async () => {
      await service.revokeForCourseReset("user-1", "course-1");

      expect(repo.update).toHaveBeenCalledWith(
        { userId: "user-1", courseId: "course-1", revoked: false },
        expect.objectContaining({ revoked: true })
      );
      expect(approvalRepo.update).toHaveBeenCalledWith(
        { userId: "user-1", courseId: "course-1", status: "pending" },
        { status: "revoked" }
      );
    });
  });
});
