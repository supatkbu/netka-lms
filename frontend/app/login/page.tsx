"use client";

import { signIn, useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Lock } from "lucide-react";
import { NetkaLogo } from "@/components/ui/NetkaLogo";

export default function LoginPage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  // Already logged in? Skip straight to the dashboard (Section 1 of the workflow).
  useEffect(() => {
    if (status === "authenticated") router.push("/dashboard");
  }, [status, router]);

  return (
    <div
      className="flex min-h-screen w-full items-center justify-center overflow-x-hidden px-4 sm:px-6"
      style={{ background: "#14213D" }}
    >
      <div className="w-full min-w-0 max-w-[460px] rounded-2xl bg-white px-5 py-8 shadow-xl sm:p-10">
        <div className="mb-7 flex max-w-full items-center justify-center overflow-hidden sm:mb-8">
          <NetkaLogo height={32} />
        </div>

        <button
          onClick={() => signIn("keycloak", { callbackUrl: "/dashboard" })}
          className="mb-3 flex min-h-12 w-full min-w-0 items-center justify-center gap-2 rounded-xl px-3 py-3 text-center text-xs font-bold leading-snug text-white sm:text-sm"
          style={{ background: "#14213D" }}
        >
          <Lock className="shrink-0" size={15} />
          <span className="min-w-0">เข้าสู่ระบบผ่าน SSO องค์กร</span>
        </button>

        <div className="mt-4 break-words px-1 text-center text-xs leading-relaxed text-muted">
          ยืนยันตัวตนผ่าน Keycloak เชื่อมกับ Active Directory ขององค์กร
        </div>
      </div>
    </div>
  );
}
