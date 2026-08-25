import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PrivacyNoticePage from "./page";
import {
  PRIVACY_NOTICE_CONTACT_PLACEHOLDER,
  PRIVACY_NOTICE_CONTROLLER_PLACEHOLDER,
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
    expect(screen.getByText(PRIVACY_NOTICE_CONTROLLER_PLACEHOLDER)).toBeInTheDocument();
    expect(screen.getByText((_, element) =>
      element?.tagName === "P" && element.textContent?.startsWith(PRIVACY_NOTICE_RETENTION_PLACEHOLDER) === true
    )).toBeInTheDocument();
    expect(screen.getByText(PRIVACY_NOTICE_CONTACT_PLACEHOLDER)).toBeInTheDocument();
  });
});
