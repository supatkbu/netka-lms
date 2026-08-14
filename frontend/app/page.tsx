import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { getPrimaryRole } from "@/lib/role";

const LANDING_PAGE = {
  employee: "/dashboard",
  manager: "/manager",
  executive: "/executive",
  admin: "/admin",
} as const;

// No UI lives at "/" itself — bounce straight to the signed-in user's own
// role's landing page (Section 1 of the workflow). middleware.ts will
// redirect further to /login if the user isn't authenticated yet. The
// topbar's role tabs still let anyone navigate to any other view from there.
export default async function RootPage() {
  const session = await getServerSession(authOptions);
  const role = getPrimaryRole((session as any)?.roles);
  redirect(LANDING_PAGE[role]);
}
