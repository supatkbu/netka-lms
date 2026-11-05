import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GroupScoreDisplay } from "./GroupScorePanel";

describe("GroupScoreDisplay", () => {
  it("does not call the on-track head-count 'ผ่านครบ' (that is a different metric: all mandatory courses passed)", () => {
    render(<GroupScoreDisplay groupScore={90} passedMemberCount={0} mandatoryMemberCount={1} />);
    expect(screen.queryByText(/ผ่านครบ/)).not.toBeInTheDocument();
    expect(screen.getByText("0/1 คนสถานะปกติ")).toBeInTheDocument();
  });

  it("explains the score definition in a tooltip", () => {
    render(<GroupScoreDisplay groupScore={100} passedMemberCount={5} mandatoryMemberCount={7} />);
    const label = screen.getByText("5/7 คนสถานะปกติ");
    expect(label.getAttribute("title")).toMatch(/เกินกำหนด/);
    expect(label.getAttribute("title")).toMatch(/ไม่ได้หมายถึงเรียนรายวิชาบังคับจบครบ/);
  });
});
