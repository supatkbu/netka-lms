"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import { api } from "./api";

export interface EmployeeOption {
  userId: string;
  userDisplayName?: string;
  position?: string;
}

type PreviewState = {
  employees: EmployeeOption[];
  selected: string | null;
  loading: boolean;
  error: string | null;
};

let previewState: PreviewState = { employees: [], selected: null, loading: false, error: null };
let employeeRequest: Promise<EmployeeOption[]> | null = null;
const previewListeners = new Set<() => void>();
let lastLoggedTargetUserId: string | null = null;

function publishPreviewState(next: PreviewState) {
  previewState = next;
  previewListeners.forEach((listener) => listener());
}

function subscribePreview(listener: () => void) {
  previewListeners.add(listener);
  return () => previewListeners.delete(listener);
}

function selectPreviewUser(userId: string | null) {
  if (previewState.selected === userId) return;
  publishPreviewState({ ...previewState, selected: userId });
}

function loadPreviewEmployees() {
  if (previewState.employees.length > 0 || employeeRequest) return employeeRequest;
  publishPreviewState({ ...previewState, loading: true, error: null });
  employeeRequest = api.team.listEmployees()
    .then((list) => {
      const selected = list.some((item) => item.userId === previewState.selected)
        ? previewState.selected
        : list[0]?.userId ?? null;
      publishPreviewState({ employees: list, selected, loading: false, error: null });
      return list;
    })
    .catch(() => {
      publishPreviewState({
        employees: [],
        selected: null,
        loading: false,
        error: "ไม่สามารถโหลดรายชื่อพนักงานได้",
      });
      return [];
    })
    .finally(() => {
      employeeRequest = null;
    });
  return employeeRequest;
}

function retryPreviewEmployees() {
  if (employeeRequest) return;
  publishPreviewState({ ...previewState, error: null });
  void loadPreviewEmployees();
}

/**
 * Returns the one effective learner context shared by AppShell and every
 * employee-facing page. Admin preview selection lives outside individual
 * page components so navigation and rapid switches cannot fall back to the
 * admin account or to a different page-local default.
 */
export function useEffectiveUserId(enabled = true) {
  const { data: session } = useSession();
  const pathname = usePathname();
  const isAdmin = !!session?.roles?.includes("admin");
  const snapshot = useSyncExternalStore(subscribePreview, () => previewState, () => previewState);

  useEffect(() => {
    if (!enabled || !isAdmin) return;
    void loadPreviewEmployees();
  }, [enabled, isAdmin]);

  useEffect(() => {
    if (!enabled || !isAdmin || !snapshot.selected || snapshot.selected === lastLoggedTargetUserId) return;
    lastLoggedTargetUserId = snapshot.selected;
    const target = snapshot.employees.find((employee) => employee.userId === snapshot.selected);
    api.audit.logImpersonation({
      targetUserId: snapshot.selected,
      targetDisplayName: target?.userDisplayName,
      adminDisplayName: session?.user?.name ?? undefined,
      route: pathname ?? undefined,
    }).catch(() => {
      // Audit telemetry must not break the preview itself.
    });
  }, [enabled, isAdmin, snapshot.selected, snapshot.employees, pathname, session]);

  const previewEnabled = enabled && isAdmin;
  const userId = previewEnabled ? snapshot.selected ?? undefined : session?.userId;
  const selectedEmployee = previewEnabled
    ? snapshot.employees.find((employee) => employee.userId === snapshot.selected) ?? null
    : null;

  return {
    userId,
    isPreviewing: previewEnabled && !!snapshot.selected,
    isAdmin,
    employees: snapshot.employees,
    selected: snapshot.selected,
    selectedEmployee,
    setSelected: selectPreviewUser,
    retryEmployeeList: retryPreviewEmployees,
    employeeListLoading: previewEnabled && snapshot.loading,
    employeeListError: previewEnabled ? snapshot.error : null,
  };
}