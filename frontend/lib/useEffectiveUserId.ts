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

export interface PreviewContext {
  viewerName: string;
  subjectName: string;
  subjectRoleLabel: string;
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
        : null;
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
 * employee-facing page. Admins use their own learner identity by default;
 * selecting an employee explicitly enters the shared read-only preview
 * context used across employee-facing pages.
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
    // previewState.selected is a module-level singleton with no ties to auth
    // session state (see comment on the module-level declaration above). A
    // normal logout is a hard `window.location.href` navigation to Keycloak
    // and back, which tears down this JS module entirely and would reset
    // `previewState` on the next real page load — no bug there. But if the
    // browser restores the PREVIOUS page from the back/forward cache
    // (bfcache) instead of loading a fresh document — e.g. an admin hits the
    // browser Back button right after logging out — the whole JS heap,
    // including this singleton, is resumed exactly as it was before
    // navigating away: still showing whichever employee was last
    // impersonated, with no session left to validate it against. `pageshow`
    // with `event.persisted === true` is the standard signal for exactly
    // this restore path, so clear the stale selection there.
    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted && previewState.selected !== null) {
        selectPreviewUser(null);
      }
    }
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, []);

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
  const userId = previewEnabled ? snapshot.selected ?? session?.userId : session?.userId;
  const selectedEmployee = previewEnabled
    ? snapshot.employees.find((employee) => employee.userId === snapshot.selected) ?? null
    : null;
  const previewContext: PreviewContext | null = previewEnabled && selectedEmployee
    ? {
        viewerName: session?.user?.name ?? "แอดมิน",
        subjectName: selectedEmployee.userDisplayName ?? selectedEmployee.userId,
        subjectRoleLabel: "พนักงาน",
      }
    : null;

  return {
    userId,
    isPreviewing: previewEnabled && !!snapshot.selected,
    isAdmin,
    employees: snapshot.employees,
    selected: snapshot.selected,
    selectedEmployee,
    previewContext,
    setSelected: selectPreviewUser,
    retryEmployeeList: retryPreviewEmployees,
    employeeListLoading: previewEnabled && snapshot.loading,
    employeeListError: previewEnabled ? snapshot.error : null,
  };
}
