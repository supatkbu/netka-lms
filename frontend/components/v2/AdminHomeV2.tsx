"use client";

import Link from "next/link";
import { ArrowRight, FileSpreadsheet, Eye, Target, UserCog } from "lucide-react";
import type { AdminOverview } from "@/lib/api";
import { PIPELINE_STAGES, buildHealth, buildQueue } from "@/lib/admin-overview-v2";
import { EmptyState } from "./EmptyState";

const CARD = "rounded-[20px] border border-v2-border bg-v2-surface p-6";
const H2 = "v2-head text-[20px] font-semibold";
const BTN = "inline-flex min-h-[40px] items-center rounded-[10px] bg-v2-muted px-4 text-[14px] font-medium hover:bg-v2-border";

const SHORTCUTS = [
  { href: "/admin/users/bulk-import", icon: FileSpreadsheet, title: "นำเข้าผู้ใช้ (CSV)", desc: "เพิ่มพนักงานเป็นชุด" },
  { href: "/admin/assign-course", icon: UserCog, title: "มอบหมายตามแผนก", desc: "กำหนดรายวิชาบังคับให้ทั้งแผนก" },
  { href: "/admin/skill-targets", icon: Target, title: "ตั้งเป้าทักษะ", desc: "เป้าหมายระดับทักษะตามตำแหน่ง" },
  { href: "/dashboard", icon: Eye, title: "ดูข้อมูลแทนผู้ใช้", desc: "เปิดมุมมองพนักงานเพื่อตรวจปัญหา" },
];

export function AdminHomeV2({ overview }: { overview: AdminOverview }) {
  const queue = buildQueue(overview);
  const health = buildHealth(overview);
  const pipeline = overview.pipeline;
  const time = new Date(overview.generatedAt).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="mx-auto flex max-w-[1360px] flex-col gap-6 px-4 py-6 md:px-6">
      <header>
        <h1 className="v2-head text-[28px] font-semibold leading-tight">งานของแอดมินวันนี้</h1>
        <div className="text-[15px] text-v2-sub">สิ่งที่ต้องจัดการและปัญหาข้อมูลที่ทำให้ตัวเลขรายงานคลาดเคลื่อน · อัปเดต {time} น.</div>
      </header>

      <section className={CARD} aria-labelledby="v2-queue">
        <h2 id="v2-queue" className={H2}>คิวงาน</h2>
        <ul className="mt-3 flex flex-col divide-y divide-v2-border">
          {queue.map((r) => {
            const hot = r.count > 0 && r.urgent;
            return (
              <li key={r.key} className="flex flex-wrap items-center gap-4 py-3">
                <div className={`v2-head w-16 shrink-0 text-right text-[34px] font-semibold leading-none ${hot ? "text-v2-danger" : r.count > 0 ? "text-v2-text" : "text-v2-sub"}`} aria-label={`${r.count} รายการ`}>{r.count}</div>
                <div className="min-w-0 flex-1" style={{ minWidth: 200 }}>
                  <div className="text-[15px] font-medium">{r.title}</div>
                  <div className="text-[13px] text-v2-sub">{r.count === 0 ? "ไม่มีงานค้าง" : r.detail}</div>
                </div>
                {r.count > 0 && (
                  <Link href={r.href} className={hot ? "inline-flex min-h-[40px] items-center gap-1 rounded-[10px] bg-v2-brand px-4 text-[14px] font-semibold text-v2-on-brand" : BTN}>
                    {r.action} <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className={CARD} aria-labelledby="v2-health">
          <h2 id="v2-health" className={H2}>สุขภาพข้อมูล</h2>
          <p className="mt-1 text-[13px] text-v2-sub">ตรวจที่ฝั่งเซิร์ฟเวอร์ ปัญหาเหล่านี้ทำให้ตัวเลขในรายงานคลาดเคลื่อน</p>
          {health.length === 0 ? (
            <div className="mt-3"><EmptyState>ไม่พบปัญหาข้อมูล</EmptyState></div>
          ) : (
            <ul className="mt-3 flex flex-col divide-y divide-v2-border">
              {health.map((h) => (
                <li key={h.key} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="v2-head w-10 shrink-0 text-right text-[24px] font-semibold text-v2-warning" aria-label={`${h.count} รายการ`}>{h.count}</span>
                  <div className="min-w-0 flex-1" style={{ minWidth: 180 }}>
                    <div className="text-[15px] font-medium">{h.title}</div>
                    <div className="text-[13px] text-v2-sub">{h.detail}</div>
                  </div>
                  <Link href={h.href} className={BTN}>แก้ไข</Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={CARD} aria-labelledby="v2-pipeline">
          <h2 id="v2-pipeline" className={H2}>สายการผลิตรายวิชา</h2>
          <p className="mt-1 text-[13px] text-v2-sub">กดแต่ละขั้นเพื่อดูรายวิชาในขั้นนั้น</p>
          <ol className="mt-4 grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))" }}>
            {PIPELINE_STAGES.map((s, i) => (
              <li key={s.key} className="relative">
                <Link href={`/admin/courses?status=${s.key}`} className="flex h-full flex-col items-center rounded-[14px] border border-v2-border bg-v2-muted px-2 py-3 text-center hover:border-v2-sub">
                  <span className="v2-head text-[28px] font-semibold leading-tight">{pipeline[s.key]}</span>
                  <span className="text-[13px] text-v2-sub">{s.label}</span>
                  <span className="sr-only">ขั้นที่ {i + 1} จาก {PIPELINE_STAGES.length}</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section aria-labelledby="v2-shortcuts">
        <h2 id="v2-shortcuts" className={`${H2} mb-3`}>ทางลัด</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {SHORTCUTS.map((s) => (
            <Link key={s.href} href={s.href} className="flex items-start gap-3 rounded-[16px] border border-v2-border bg-v2-surface p-4 hover:border-v2-sub">
              <span className="rounded-[12px] bg-v2-muted p-2"><s.icon size={18} aria-hidden="true" /></span>
              <span>
                <span className="block text-[15px] font-medium">{s.title}</span>
                <span className="block text-[13px] text-v2-sub">{s.desc}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
