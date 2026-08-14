"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import { api } from "./api";

export interface EmployeeOption {
  userId: string;
  userDisplayName?: string;
  position?: string;
}

// Module-scope (not component/hook state) on purpose: this hook is called
// independently on every page that has a "view as" selector (dashboard,
// certificates, catalog, ...), each with its own local `selected` state that
// resets on remount and re-defaults to the same employee (list[0]). Without
// this module-level dedup, simply navigating between two pages while
// previewing the SAME employee would log a fresh "started previewing" event
// on every single page load — exactly the per-navigation noise the audit
// trail should NOT produce (a real switch to a DIFFERENT employee always
// still logs, since that changes this value). Persists for the lifetime of
// the JS bundle in this browser tab (client-side navigation keeps it; a hard
// refresh clears it, which is fine — that's a genuinely new browsing session).
let lastLoggedTargetUserId: string | null = null;

// Same reasoning as useEffectiveManagerId, one zone over: admin's own
// account has no real enrollments/goals/certificates worth looking at in
// the employee zone, so this swaps in a real employee's id (defaulting to
// the first one) for an admin session, and exposes the employee list so
// pages can render a selector. Real employees viewing their own zone are
// unaffected — this only ever swaps the id out for an admin session.
export function useEffectiveUserId() {
  const { data: session } = useSession();
  const pathname = usePathname();
  const isAdmin = !!session?.roles?.includes("admin");
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    api.team.listEmployees().then((list) => {
      setEmployees(list);
      setSelected((cur) => cur ?? list[0]?.userId ?? null);
    });
  }, [isAdmin]);

  // Audit trail for the impersonation/"view as" feature (previously had ZERO
  // record anywhere — see backend/src/audit/impersonation-audit-log.entity.ts).
  // Fires once per real employee switch, not per page navigation/API call —
  // see the lastLoggedTargetUserId comment above for how that's enforced.
  useEffect(() => {
    if (!isAdmin || !selected || selected === lastLoggedTargetUserId) return;
    lastLoggedTargetUserId = selected;
    const target = employees.find((e) => e.userId === selected);
    api.audit
      .logImpersonation({
        targetUserId: selected,
        targetDisplayName: target?.userDisplayName,
        adminDisplayName: session?.user?.name ?? undefined,
        route: pathname ?? undefined,
      })
      .catch(() => {
        // Best-effort — a failed audit call must never block or degrade the
        // actual "view as" feature for the admin using it.
      });
  }, [isAdmin, selected, employees, pathname, session]);

  const userId = isAdmin ? selected ?? undefined : session?.userId;
  return { userId, isPreviewing: isAdmin, employees, selected, setSelected };
}
