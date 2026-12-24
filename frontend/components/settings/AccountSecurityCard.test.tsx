import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AccountSecurityCard } from "./AccountSecurityCard";

vi.mock("next-auth/react", () => ({ signIn: vi.fn() }));

const URL = "https://sso.example/realms/r/account";

describe("AccountSecurityCard", () => {
  it("shows the 2FA setup button for email/password accounts", () => {
    render(<AccountSecurityCard accountConsoleUrl={URL} otpSetupEnabled identityProviders={[]} />);
    expect(screen.getByRole("button", { name: "ตั้งค่า 2FA" })).toBeTruthy();
    expect(screen.queryByText(/เข้าสู่ระบบผ่าน Microsoft/)).toBeNull();
  });

  it("hides the 2FA setup button and points to Microsoft MFA for Microsoft-linked accounts", () => {
    render(<AccountSecurityCard accountConsoleUrl={URL} otpSetupEnabled identityProviders={["microsoft"]} />);
    expect(screen.queryByRole("button", { name: "ตั้งค่า 2FA" })).toBeNull();
    expect(screen.getByText(/เข้าสู่ระบบผ่าน Microsoft/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /mysignins\.microsoft\.com/ }).getAttribute("href")).toBe(
      "https://mysignins.microsoft.com/security-info",
    );
  });

  it("links to the Keycloak 25 account-console routes", () => {
    render(<AccountSecurityCard accountConsoleUrl={URL} otpSetupEnabled identityProviders={[]} />);
    expect(screen.getByRole("link", { name: /ดูอุปกรณ์/ }).getAttribute("href")).toBe(`${URL}/account-security/device-activity`);
    expect(screen.getByRole("link", { name: /ยกเลิกการใช้ OTP/ }).getAttribute("href")).toBe(`${URL}/account-security/signing-in`);
  });

  it("hides the setup button when the admin toggle is off", () => {
    render(<AccountSecurityCard accountConsoleUrl={URL} otpSetupEnabled={false} identityProviders={[]} />);
    expect(screen.queryByRole("button", { name: "ตั้งค่า 2FA" })).toBeNull();
  });
});
