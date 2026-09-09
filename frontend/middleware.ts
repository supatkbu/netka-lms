import { withAuth } from "next-auth/middleware";
import { NextResponse } from "next/server";

type Role = "admin" | "executive" | "manager" | "employee";

const LANDING_PAGE: Record<Role, string> = {
  employee: "/dashboard",
  manager: "/manager",
  executive: "/executive",
  admin: "/admin",
};

const EMPLOYEE_PATHS = ["/dashboard", "/catalog", "/path", "/certificates", "/course", "/learning", "/discussion", "/settings"];

function requiredRoleFor(pathname: string): Role | null {

  if (pathname.startsWith("/admin")) return "admin";
  if (pathname.startsWith("/manager")) return "manager";
  if (pathname.startsWith("/executive")) return "executive";
  if (EMPLOYEE_PATHS.some((path) => pathname === path || pathname.startsWith(path + "/"))) return "employee";
  return null;
}

export default withAuth(
  function middleware(req) {
    const roles = ((req.nextauth.token?.roles as string[]) ?? []);
    if (roles.includes("admin")) return NextResponse.next();
    const required = requiredRoleFor(req.nextUrl.pathname);
    if (required && !roles.includes(required)) {
      const ownRole = (["executive", "manager", "employee"] as Role[]).find((role) => roles.includes(role)) ?? "employee";
      return NextResponse.redirect(new URL(LANDING_PAGE[ownRole], req.url));
    }
    return NextResponse.next();
  },
  {
    callbacks: { authorized: ({ token }) => !!token },
    pages: { signIn: "/login" },
  },
);

export const config = {
  matcher: ["/((?!login|verify|privacy|api/auth|api/certificates/verify|_next/static|_next/image|favicon.ico|icon.png|netka-logo.png|robots.txt|manifest.webmanifest).*)"],
};
