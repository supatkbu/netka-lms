"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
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

// `loader` is which real list to fetch — company-wide (`api.team.listEmployees`,
// admin) or scoped to one manager's own real direct reports
// (`api.team.listTeam(managerId)`, backend-enforced — see
// useEffectiveUserId's `isManager` branch below). The caching/pub-sub
// mechanics here are unchanged from before that branch existed.
function loadPreviewEmployees(loader: () => Promise<EmployeeOption[]>) {
  if (previewState.employees.length > 0 || employeeRequest) return employeeRequest;
  publishPreviewState({ ...previewState, loading: true, error: null });
  employeeRequest = loader()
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

function retryPreviewEmployees(loader: () => Promise<EmployeeOption[]>) {
  if (employeeRequest) return;
  publishPreviewState({ ...previewState, error: null });
  void loadPreviewEmployees(loader);
}

/**
 * Returns the one effective learner context shared by AppShell and every
 * employee-facing page. Admins use their own learner identity by default;
 * selecting an employee explicitly enters the shared read-only preview
 * context used across employee-facing pages.
 *
 * A manager (non-admin) gets the same preview mechanic scoped to their own
 * real direct reports only — `api.team.listTeam(managerId)`, the same
 * backend-enforced roster every other manager-facing page already uses, so
 * a manager can never browse into an employee outside their own team.
 * Purely additive: the `isAdmin` branch below is untouched from before this
 * existed, so admin/plain-employee behavior is unchanged.
 */
export function useEffectiveUserId(enabled = true) {
  const { data: session } = useSession();
  const pathname = usePathname();
  const isAdmin = !!session?.roles?.includes("admin");
  const isManager = !isAdmin && !!session?.roles?.includes("manager");
  const canPreview = isAdmin || isManager;
  const snapshot = useSyncExternalStore(subscribePreview, () => previewState, () => previewState);

  const employeeLoader = useMemo(() => {
    if (isAdmin) return () => api.team.listEmployees();
    if (isManager && session?.userId) {
      const managerId = session.userId;
      return () =>
        api.team.listTeam(managerId).then((rows) =>
          rows.map((row) => ({ userId: row.userId, userDisplayName: row.userDisplayName, position: row.position }))
        );
    }
    return null;
  }, [isAdmin, isManager, session?.userId]);

  useEffect(() => {
    if (!enabled || !canPreview || !employeeLoader) return;
    void loadPreviewEmployees(employeeLoader);
  }, [enabled, canPreview, employeeLoader]);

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
    if (!enabled || !canPreview || !snapshot.selected || snapshot.selected === lastLoggedTargetUserId) return;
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
  }, [enabled, canPreview, snapshot.selected, snapshot.employees, pathname, session]);

  const previewEnabled = enabled && canPreview;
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
    canPreview,
    employees: snapshot.employees,
    selected: snapshot.selected,
    selectedEmployee,
    previewContext,
    setSelected: selectPreviewUser,
    retryEmployeeList: () => employeeLoader && retryPreviewEmployees(employeeLoader),
    employeeListLoading: previewEnabled && snapshot.loading,
    employeeListError: previewEnabled ? snapshot.error : null,
  };
}
