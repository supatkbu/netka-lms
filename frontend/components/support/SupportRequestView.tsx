"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { AlertTriangle, ArrowRight, ShieldCheck } from "lucide-react";

function supportNewTopicPath(roles: string[] | undefined): string {
  if (roles?.includes("admin")) return "/admin/discussion/new?support=1";
  if (roles?.includes("executive")) return "/executive/discussion/new?support=1";
  if (roles?.includes("manager")) return "/manager/discussion/new?support=1";
  return "/discussion/new?support=1";
}

export function SupportRequestView() {
  const { data: session } = useSession();
  const href = supportNewTopicPath(session?.roles);

  return (
    <main className="mx-auto max-w-3xl p-8">
      <section className="rounded-2xl border border-red/20 bg-white p-7 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-red/10 p-2.5 text-red" aria-hidden="true"><AlertTriangle size={24} /></span>
          <div>
            <h1 className="text-2xl font-bold text-ink">แจ้งปัญหาเร่งด่วน</h1>
            <p className="mt-2 text-sm leading-6 text-muted">
              ส่งคำขอให้ทีมที่เกี่ยวข้องตรวจสอบผ่านช่องทางส่วนตัวใน Netka Academy
            </p>
          </div>
        </div>

        <div className="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          กรณีระบบล่มหรือกระทบผู้ใช้งานจำนวนมาก ให้ระบุผลกระทบและเวลาที่เริ่มเกิดปัญหาในรายละเอียด
        </div>

        <Link
          href={href}
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white"
          aria-label="สร้างคำขอ Support แบบส่วนตัว"
        >
          สร้างคำขอ Support <ArrowRight size={16} aria-hidden="true" />
        </Link>

        <p className="mt-5 flex items-start gap-2 text-xs leading-5 text-muted">
          <ShieldCheck size={15} className="mt-0.5 shrink-0 text-teal" aria-hidden="true" />
          คำขอจะตั้งเป็นความสำคัญสูงและมองเห็นได้เฉพาะผู้เกี่ยวข้อง คุณไม่ควรใส่รหัสผ่าน โทเค็น หรือข้อมูลส่วนบุคคลในรายละเอียด
        </p>
      </section>
    </main>
  );
}