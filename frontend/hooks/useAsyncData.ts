"use client";

import { DependencyList, useCallback, useEffect, useRef, useState } from "react";

export interface UseAsyncDataResult<T> {
  data: T | null;
  loading: boolean;
  loadError: string | null;
  // Manually re-run `fetcher` without changing any of `deps` — mirrors the
  // page-local `load()` functions this hook replaces (e.g. manager/page.tsx
  // called `load()` again after an evaluation/extend-due-date mutation to
  // refresh the dashboard without touching a filter).
  reload: () => void;
}

/**
 * Shared loading/error/data 3-state — every page audited in
 * NETKA_IMPROVEMENTS.md §3.2/§"summary priority" item 4 (admin/page.tsx,
 * executive/page.tsx, manager/page.tsx, etc.) hand-rolled the exact same
 * `useState` x3 + `useEffect` + `.catch((err) => setLoadError(err.message))`
 * pattern. This hook is that pattern, extracted once — same real error
 * message convention (`err.message`, never swallowed/replaced by a generic
 * string) so migrating a page to this hook does not change what a user
 * sees on failure.
 *
 * A stale response from a superseded call (e.g. `deps` changed again before
 * the first fetch resolved) is dropped rather than applied — same
 * `loadGeneration` guard idea already used by dashboard/page.tsx and
 * catalog/page.tsx, just generalized here instead of hand-rolled per page.
 */
export function useAsyncData<T>(fetcher: () => Promise<T>, deps: DependencyList = []): UseAsyncDataResult<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const generation = useRef(0);
  // fetcher is intentionally NOT a dependency of the effect below — callers
  // routinely pass a fresh inline closure every render (same as this hook's
  // callers' own previous `useEffect(load, [...])` pattern did), so only
  // `deps`/reload() control when a fetch actually re-runs.
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    const current = ++generation.current;
    setLoading(true);
    setLoadError(null);
    fetcherRef
      .current()
      .then((result) => {
        if (generation.current !== current) return;
        setData(result);
      })
      .catch((err: any) => {
        if (generation.current !== current) return;
        setLoadError(err?.message ?? "โหลดข้อมูลไม่สำเร็จ");
      })
      .finally(() => {
        if (generation.current === current) setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, reloadToken]);

  const reload = useCallback(() => setReloadToken((t) => t + 1), []);

  return { data, loading, loadError, reload };
}
