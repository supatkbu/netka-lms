import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ overview: vi.fn() }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<any>()), api: { skillWorkspace: { departmentOverview: mocks.overview } } }));

import { DepartmentSkillOverview } from "./DepartmentSkillOverview";

const overview = (department: string, memberCount: number) => ({
  department, policyApproved: true, memberCount, assessedCount: 0, skills: [],
});

describe("DepartmentSkillOverview default department", () => {
  beforeEach(() => mocks.overview.mockReset());

  it("starts on the first department that actually has employees, not an empty one like Marketing", async () => {
    mocks.overview.mockImplementation(async (d: string) => overview(d, d === "Solution" ? 4 : 0));
    render(<DepartmentSkillOverview departments={["Marketing", "Sales", "Solution"]} />);
    await waitFor(() => expect(screen.getByLabelText("ภาพรวมทักษะแผนก")).toHaveValue("Solution"));
    expect(screen.getByText("4")).toBeInTheDocument();
  });

  it("falls back to the first department when every department is empty", async () => {
    mocks.overview.mockImplementation(async (d: string) => overview(d, 0));
    render(<DepartmentSkillOverview departments={["Marketing", "Sales"]} />);
    await waitFor(() => expect(mocks.overview.mock.calls.length).toBeGreaterThanOrEqual(3));
    expect(screen.getByLabelText("ภาพรวมทักษะแผนก")).toHaveValue("Marketing");
  });
});
