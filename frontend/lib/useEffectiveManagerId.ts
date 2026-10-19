"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useSession } from "next-auth/react";
import { api } from "./api";

export interface ManagerOption {
  managerId: string;
  managerDisplayName?: string;
  teamSize: number;
}

// Admin has no real team of their own, so the manager zone's "view as
// หัวหน้างาน" preview previously used the admin's own userId and always
// showed a genuinely empty team — correct data, just nothing real to look
// at. For an admin, this instead picks a REAL manager (defaulting to
// whoever has the biggest team) so the preview shows actual team data, and
// exposes the manager list so pages can render a selector to switch between
// them. Real managers viewing their own zone are unaffected — this only
// ever swaps the id out for an admin session.
// The chosen team lives in a module-level store (not per-hook state) so the app
// shell's "ดูในฐานะแอดมิน" bar and the page body always agree on it.
let selectedStore: string | null = null;
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
const getSnapshot = () => selectedStore;
const setSelectedStore = (next: string | null | ((cur: string | null) => string | null)) => {
  const value = typeof next === "function" ? next(selectedStore) : next;
  if (value === selectedStore) return;
  selectedStore = value;
  listeners.forEach((l) => l());
};

export function useEffectiveManagerId() {
  const { data: session } = useSession();
  const isAdmin = !!session?.roles?.includes("admin");
  const [managers, setManagers] = useState<ManagerOption[]>([]);
  const selected = useSyncExternalStore(subscribe, getSnapshot, () => null);
  const setSelected = setSelectedStore;

  useEffect(() => {
    if (!isAdmin) return;
    api.team.listManagers().then((list) => {
      setManagers(list);
      setSelectedStore((cur) => cur ?? list[0]?.managerId ?? null);
    });
  }, [isAdmin]);

  const managerId = isAdmin ? selected ?? undefined : session?.userId;
  return { managerId, isPreviewing: isAdmin, managers, selected, setSelected };
}
