import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const adminSummary = vi.fn().mockResolvedValue({
  generatedAt: "2026-10-05T00:00:00.000Z",
  totals: { employees: 3, ok: 1, noDepartment: 1, noPolicy: 1, ready: 0 },
  departmentsWithoutPolicy: ["Marketing"],
  rows: [
    { userId: "u1", name: "สมชาย", department: "Project Delivery", position: "Engineer", status: "ok", ready: false, atTarget: 3, profileSize: 8, avgLevel: 1.5, managerAssessed: false, evidenceCount: 4, mustHaveMissing: [], missingSkills: ["Risk", "UAT"], skills: [] },
    { userId: "u2", name: "สมหญิง", department: null, position: null, status: "no_department", ready: null, atTarget: 0, profileSize: 0, avgLevel: null, managerAssessed: false, evidenceCount: 0, mustHaveMissing: [], missingSkills: [], skills: [] },
    { userId: "u3", name: "วิชัย", department: "Marketing", position: null, status: "no_policy", ready: null, atTarget: 0, profileSize: 0, avgLevel: null, managerAssessed: false, evidenceCount: 0, mustHaveMissing: [], missingSkills: [], skills: [] },
  ],
});

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/api", () => ({ api: { skillWorkspace: { adminSummary: () => adminSummary(), exportAdminSummary: vi.fn() } } }));

import { SkillResultsTable } from "./SkillResultsTable";

describe("SkillResultsTable", () => {
  it("shows every employee with a result or the reason it is missing, and opens a profile on click", async () => {
    const onOpen = vi.fn();
    const onGoPolicy = vi.fn();
    render(<SkillResultsTable onOpen={onOpen} onGoPolicy={onGoPolicy} />);

    expect(await screen.findByText("สมชาย")).toBeTruthy();
    expect(screen.getByText("3/8")).toBeTruthy();
    expect(screen.getByText("Risk, UAT")).toBeTruthy();
    expect(screen.getAllByText("ยังไม่มีแผนก").length).toBeGreaterThan(0);
    expect(screen.getByText(/1 คนยังไม่ได้ตั้งแผนก/)).toBeTruthy();
    expect(screen.getByText(/\(Marketing\)/)).toBeTruthy();

    fireEvent.click(screen.getByText("สมชาย"));
    expect(onOpen).toHaveBeenCalledWith("u1");
    fireEvent.click(screen.getByText("ตั้งค่านโยบายแผนก"));
    expect(onGoPolicy).toHaveBeenCalled();
  });

  it("filters by status", async () => {
    render(<SkillResultsTable onOpen={() => {}} onGoPolicy={() => {}} />);
    await screen.findByText("สมชาย");
    fireEvent.change(screen.getByLabelText("กรองตามสถานะ"), { target: { value: "no_policy" } });
    expect(screen.queryByText("สมชาย")).toBeNull();
    expect(screen.getByText("วิชัย")).toBeTruthy();
  });
});
