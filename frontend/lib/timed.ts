// Awaits a set of named requests together (like Promise.allSettled) and, when
// the slowest one takes longer than thresholdMs, reports how long each one
// took. The dashboard waits for all of its requests before leaving the
// skeleton, so the slowest request sets the wait; this says which one it is.

export type Timing = { name: string; ms: number; ok: boolean };

export async function timedAll<T extends Record<string, Promise<unknown>>>(
  requests: T,
  opts: { thresholdMs?: number; report?: (timings: Timing[]) => void; now?: () => number } = {}
): Promise<{ [K in keyof T]: PromiseSettledResult<Awaited<T[K]>> }> {
  const { thresholdMs = 3000, now = () => performance.now() } = opts;
  const report = opts.report ?? ((timings: Timing[]) => console.warn("[slow-load]", timings));
  const start = now();
  const timings: Timing[] = [];
  const names = Object.keys(requests);
  const settled = await Promise.all(
    names.map((name) =>
      requests[name].then(
        (value) => {
          timings.push({ name, ms: Math.round(now() - start), ok: true });
          return { status: "fulfilled", value } as PromiseFulfilledResult<unknown>;
        },
        (reason) => {
          timings.push({ name, ms: Math.round(now() - start), ok: false });
          return { status: "rejected", reason } as PromiseRejectedResult;
        }
      )
    )
  );
  if (Math.max(0, ...timings.map((t) => t.ms)) > thresholdMs) report(timings);
  return Object.fromEntries(names.map((n, i) => [n, settled[i]])) as never;
}
