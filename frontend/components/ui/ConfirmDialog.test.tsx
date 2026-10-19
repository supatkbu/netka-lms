import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useConfirm } from "./ConfirmDialog";

function Harness({ onResult }: { onResult: (ok: boolean) => void }) {
  const { confirm, confirmDialog } = useConfirm();
  return (
    <>
      <button onClick={async () => onResult(await confirm({ title: "ลบผู้ใช้", destructive: true, requireText: "สมชาย ใจดี", confirmLabel: "ลบ" }))}>open</button>
      {confirmDialog}
    </>
  );
}

describe("ConfirmDialog requireText", () => {
  it("keeps the confirm button disabled until the exact text is typed", async () => {
    const results: boolean[] = [];
    render(<Harness onResult={(ok) => results.push(ok)} />);
    fireEvent.click(screen.getByText("open"));
    const confirmBtn = screen.getByRole("button", { name: "ลบ" });
    expect(confirmBtn).toBeDisabled();

    const input = screen.getByLabelText(/พิมพ์/);
    fireEvent.change(input, { target: { value: "สมชาย" } });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(input, { target: { value: "สมชาย ใจดี" } });
    expect(confirmBtn).toBeEnabled();
    await act(async () => { fireEvent.click(confirmBtn); });
    expect(results).toEqual([true]);
  });
});
