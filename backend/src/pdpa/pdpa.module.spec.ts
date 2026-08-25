import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import {
  CURRENT_PRIVACY_NOTICE_VERSION,
  PdpaController,
  PdpaService,
  SetConsentDto,
} from "./pdpa.module";

describe("PDPA Privacy Notice acknowledgement", () => {
  const dto = (): SetConsentDto => ({
    granted: true,
    recordType: "privacy_notice_acknowledgement",
    noticeVersion: CURRENT_PRIVACY_NOTICE_VERSION,
  });

  const makeService = () => {
    const consentRepo = {
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => ({ consentId: `ack-${Math.random()}`, createdAt: new Date(), ...value })),
      findOne: jest.fn(),
    } as any;
    const unused = {} as any;
    const service = new PdpaService(
      consentRepo,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused
    );
    return { service, consentRepo };
  };

  it("appends a new row for every acknowledgement and derives source server-side", async () => {
    const { service, consentRepo } = makeService();

    await service.setConsent("user-1", dto());
    await service.setConsent("user-1", dto());

    expect(consentRepo.save).toHaveBeenCalledTimes(2);
    expect(consentRepo.create).toHaveBeenLastCalledWith({
      userId: "user-1",
      granted: true,
      source: `privacy-notice:${CURRENT_PRIVACY_NOTICE_VERSION}`,
      recordType: "privacy_notice_acknowledgement",
      noticeVersion: CURRENT_PRIVACY_NOTICE_VERSION,
    });
    expect(consentRepo.update).toBeUndefined();
    expect(consentRepo.delete).toBeUndefined();
  });

  it("queries the latest row deterministically", async () => {
    const { service, consentRepo } = makeService();
    consentRepo.findOne.mockResolvedValue({ consentId: "latest" });

    await expect(service.getConsent("user-1")).resolves.toEqual({ consentId: "latest" });
    expect(consentRepo.findOne).toHaveBeenCalledWith({
      where: { userId: "user-1" },
      order: { createdAt: "DESC", consentId: "DESC" },
    });
  });

  it("uses the verified JWT subject and never a client-supplied user id", async () => {
    const service = { setConsent: jest.fn().mockResolvedValue({ consentId: "ack-1" }) } as any;
    const controller = new PdpaController(service);
    const maliciousBody = { ...dto(), userId: "victim-user" } as SetConsentDto;

    await controller.setConsent(maliciousBody, { user: { sub: "signed-in-user" } });

    expect(service.setConsent).toHaveBeenCalledWith("signed-in-user", maliciousBody);
  });

  it.each([
    ["a withdrawal disguised as acknowledgement", { ...dto(), granted: false }],
    ["an arbitrary record type", { ...dto(), recordType: "data_processing_consent" }],
    ["an unapproved notice version", { ...dto(), noticeVersion: "2099-01-01" }],
  ])("rejects %s", (_label, value) => {
    const errors = validateSync(plainToInstance(SetConsentDto, value));
    expect(errors.length).toBeGreaterThan(0);
  });
});
