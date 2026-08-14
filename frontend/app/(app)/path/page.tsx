"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// /path was merged into /dashboard's "เส้นทาง & ทักษะ" tab (redesign
// approved after a proposal comparing the old 2-page/16-block layout
// against this one) — kept as a redirect rather than deleted so any old
// bookmark/link still lands somewhere real.
export default function PathRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/dashboard?tab=growth");
  }, [router]);
  return <div className="p-8 text-sm text-muted">กำลังนำทางไปหน้าใหม่...</div>;
}
