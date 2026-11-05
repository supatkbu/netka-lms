import type { Role } from "@/lib/role";

// Admin-only buttons must follow the VIEW the user is looking at (employee,
// manager, executive, admin tab), not the highest role their account holds —
// otherwise an admin browsing the employee screens sees "ปิดกระทู้ (ผู้ดูแล)"
// and "ปักหมุด". The server still enforces every action; this only decides
// what to show. The shared discussion screens are told their view by basePath.

export function viewRoleFromBasePath(basePath: string): Role {
  if (basePath.startsWith("/admin")) return "admin";
  if (basePath.startsWith("/manager")) return "manager";
  if (basePath.startsWith("/executive")) return "executive";
  return "employee";
}

export function canModerateInView(basePath: string, roles: string[]): boolean {
  const view = viewRoleFromBasePath(basePath);
  if (view === "admin") return roles.includes("admin");
  if (view === "manager") return roles.includes("manager") || roles.includes("admin");
  return false;
}

export function canReopenInView(basePath: string, roles: string[]): boolean {
  return viewRoleFromBasePath(basePath) === "admin" && roles.includes("admin");
}
