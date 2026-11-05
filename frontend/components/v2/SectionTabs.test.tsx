import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/admin/programs";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

import { PROGRAM_TABS, SectionTabs } from "./SectionTabs";

describe("SectionTabs", () => {
  beforeEach(() => document.documentElement.classList.remove("ui-v2"));

  it("renders nothing while ui_v2 is off, so v1 pages are unchanged", () => {
    const { container } = render(<SectionTabs tabs={PROGRAM_TABS} />);
    expect(container.innerHTML).toBe("");
  });

  it("marks the current tab and links to the other one under ui_v2", async () => {
    document.documentElement.classList.add("ui-v2");
    pathname = "/admin/learning-tracks";
    render(<SectionTabs tabs={PROGRAM_TABS} />);
    const tabs = await screen.findAllByRole("link");
    expect(tabs.map((t) => t.textContent)).toEqual(["Program", "Learning Track"]);
    expect(tabs[1].getAttribute("aria-current")).toBe("page");
    expect(tabs[0].getAttribute("aria-current")).toBeNull();
    expect(tabs[0].getAttribute("href")).toBe("/admin/programs");
  });
});
