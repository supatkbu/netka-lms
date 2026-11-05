import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PrivacyNoticeGate, PRIVACY_NOTICE_VERSION } from "./PrivacyNoticeGate";

const getMyConsent = vi.fn();
const acknowledgePrivacyNotice = vi.fn();
vi.mock("@/lib/api", () => ({
  api: {
    pdpa: {
      getMyConsent: (...args: unknown[]) => getMyConsent(...args),
      acknowledgePrivacyNotice: (...args: unknown[]) => acknowledgePrivacyNotice(...args),
    },
  },
}));

const currentRecord = {
  granted: true,
  recordType: "privacy_notice_acknowledgement",
  noticeVersion: PRIVACY_NOTICE_VERSION,
};

describe("PrivacyNoticeGate", () => {
  beforeEach(() => {
    getMyConsent.mockReset();
    acknowledgePrivacyNotice.mockReset();
    document.body.style.overflow = "";
  });

  it("fails closed while the acknowledgement check is pending", () => {
    getMyConsent.mockReturnValue(new Promise(() => undefined));
    render(<div><button>Underlying action</button><PrivacyNoticeGate /></div>);

    expect(screen.getByRole("dialog")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status")).toHaveTextContent("กำลังตรวจสอบ");
    expect(screen.getByText("Underlying action").closest("button")).toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("blocks until the server confirms the current notice acknowledgement", async () => {
    getMyConsent.mockResolvedValue(null);
    acknowledgePrivacyNotice.mockResolvedValue(currentRecord);
    render(<PrivacyNoticeGate />);

    const button = await screen.findByRole("button", { name: "รับทราบประกาศความเป็นส่วนตัว" });
    fireEvent.click(button);
    await waitFor(() => expect(acknowledgePrivacyNotice).toHaveBeenCalledWith(PRIVACY_NOTICE_VERSION));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("names the data controller on the acknowledgement dialog", async () => {
    getMyConsent.mockResolvedValue(null);
    render(<PrivacyNoticeGate />);
    expect(await screen.findByText(/ผู้ควบคุมข้อมูลส่วนบุคคล: Netka System Co\., Ltd\./)).toBeInTheDocument();
  });

  it("does not prompt again for an explicit current-version record", async () => {
    getMyConsent.mockResolvedValue(currentRecord);
    render(<PrivacyNoticeGate />);
    await waitFor(() => expect(getMyConsent).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("rejects a legacy source-only record", async () => {
    getMyConsent.mockResolvedValue({ granted: true, source: `privacy-notice:${PRIVACY_NOTICE_VERSION}` });
    render(<PrivacyNoticeGate />);
    expect(await screen.findByRole("button", { name: "รับทราบประกาศความเป็นส่วนตัว" })).toBeInTheDocument();
  });

  it("requires acknowledgement for a stale or denied record", async () => {
    getMyConsent.mockResolvedValue({ ...currentRecord, granted: false, noticeVersion: "2025-01-01" });
    render(<PrivacyNoticeGate />);
    expect(await screen.findByRole("button", { name: "รับทราบประกาศความเป็นส่วนตัว" })).toBeInTheDocument();
  });

  it("remains blocked when POST returns a malformed acknowledgement", async () => {
    getMyConsent.mockResolvedValue(null);
    acknowledgePrivacyNotice.mockResolvedValue({ granted: true });
    render(<PrivacyNoticeGate />);
    fireEvent.click(await screen.findByRole("button", { name: "รับทราบประกาศความเป็นส่วนตัว" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("server did not confirm");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("fails closed when the initial check fails", async () => {
    getMyConsent.mockRejectedValue(new Error("offline"));
    render(<PrivacyNoticeGate />);
    expect(await screen.findByRole("button", { name: "รับทราบประกาศความเป็นส่วนตัว" })).toBeInTheDocument();
  });
});
