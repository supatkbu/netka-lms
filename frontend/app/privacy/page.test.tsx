import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PrivacyNoticePage from "./page";
import {
  PRIVACY_NOTICE_CONTACT_LINES,
  PRIVACY_NOTICE_CONTROLLER,
  PRIVACY_NOTICE_DPO_CONTACT_NOTE,
  PRIVACY_NOTICE_LEGAL_STATUS,
  PRIVACY_NOTICE_RETENTION_PLACEHOLDER,
  PRIVACY_NOTICE_VERSION,
} from "@/lib/privacyNotice";

vi.mock("@/components/ui/NetkaLogo", () => ({ NetkaLogo: () => <div>Netka</div> }));

describe("PrivacyNoticePage", () => {
  it("uses the shared version and exposes unresolved Legal dependencies", () => {
    render(<PrivacyNoticePage />);
    expect(screen.getByText(new RegExp(PRIVACY_NOTICE_VERSION))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(PRIVACY_NOTICE_LEGAL_STATUS))).toBeInTheDocument();
    expect(screen.getByText(PRIVACY_NOTICE_CONTROLLER)).toBeInTheDocument();
    expect(screen.getByText((_, element) =>
      element?.tagName === "P" && element.textContent?.startsWith(PRIVACY_NOTICE_RETENTION_PLACEHOLDER) === true
    )).toBeInTheDocument();
    for (const line of PRIVACY_NOTICE_CONTACT_LINES) expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.getByText(PRIVACY_NOTICE_DPO_CONTACT_NOTE)).toBeInTheDocument();
  });

  it("shows Netka System as the controller with its published contact details, and no controller/contact placeholder", () => {
    const { container } = render(<PrivacyNoticePage />);
    expect(container.textContent).toContain("Netka System Co., Ltd.");
    expect(container.textContent).toContain("contact@netkasystem.com");
    expect(container.textContent).toContain("0105548030573");
    expect(container.textContent).not.toMatch(/LEGAL\/DPO TO COMPLETE/);
  });

  it("does not claim the notice is approved while retention is still a placeholder", () => {
    const { container } = render(<PrivacyNoticePage />);
    expect(container.textContent).toContain(PRIVACY_NOTICE_LEGAL_STATUS);
    expect(container.textContent).toContain(PRIVACY_NOTICE_RETENTION_PLACEHOLDER);
  });
});
