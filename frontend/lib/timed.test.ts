import { describe, expect, it, vi } from "vitest";
import { timedAll } from "./timed";

describe("timedAll", () => {
  it("settles every request, keeps result order, and reports each request's duration once the total is slow", async () => {
    const report = vi.fn();
    let now = 0;
    const clock = () => now;
    const slow = () => new Promise<string>((r) => setTimeout(() => { now += 4000; r("slow"); }, 5));
    const results = await timedAll(
      { fast: Promise.resolve("fast"), slow: slow(), broken: Promise.reject(new Error("x")) },
      { thresholdMs: 3000, report, now: clock }
    );
    expect(results.fast).toMatchObject({ status: "fulfilled", value: "fast" });
    expect(results.slow).toMatchObject({ status: "fulfilled", value: "slow" });
    expect(results.broken.status).toBe("rejected");
    expect(report).toHaveBeenCalledTimes(1);
    const timings = report.mock.calls[0][0] as { name: string; ms: number; ok: boolean }[];
    expect(timings.find((t) => t.name === "slow")).toMatchObject({ ms: 4000, ok: true });
    expect(timings.find((t) => t.name === "broken")).toMatchObject({ ok: false });
  });

  it("stays silent when everything is fast", async () => {
    const report = vi.fn();
    await timedAll({ a: Promise.resolve(1) }, { thresholdMs: 3000, report, now: () => 0 });
    expect(report).not.toHaveBeenCalled();
  });
});
