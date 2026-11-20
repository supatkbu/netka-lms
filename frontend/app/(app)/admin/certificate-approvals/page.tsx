"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Award, Search } from "lucide-react";
import { api, type CertificateApproval } from "@/lib/api";

export default function CertificateApprovalsPage() {
  const [items, setItems] = useState<CertificateApproval[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [approvingId, setApprovingId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await api.certificates.pendingApprovals());
    } catch (err) {
      setError(err instanceof Error ? err.message : "โหลดรายการรออนุมัติไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("th");
    if (!needle) return items;
    return items.filter((item) =>
      `${item.userDisplayName} ${item.courseTitle}`.toLocaleLowerCase("th").includes(needle)
    );
  }, [items, query]);

  const approve = async (approvalId: string) => {
    setApprovingId(approvalId);
    setError(null);
    try {
      await api.certificates.approve(approvalId);
      setItems((current) => current.filter((item) => item.approvalId !== approvalId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "อนุมัติใบประกาศไม่สำเร็จ");
    } finally {
      setApprovingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center gap-2">
          <Award className="text-teal" size={22} />
          <h1 className="text-xl font-bold text-ink">อนุมัติใบประกาศ</h1>
        </div>
        <p className="mt-1 text-sm text-muted">
          ผู้เรียนที่ผ่านเงื่อนไขรายวิชาจะเข้าคิวนี้ เพื่อให้แอดมินตรวจและออกใบประกาศ
        </p>
      </div>

      <div className="relative max-w-xl">
        <Search className="absolute left-3 top-2.5 text-muted" size={17} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="ค้นหาชื่อพนักงานหรือรายวิชา"
          className="w-full rounded-xl border border-gray-200 bg-white py-2 pl-10 pr-3 text-sm"
        />
      </div>

      {error && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        {loading ? (
          <div className="p-6 text-sm text-muted">กำลังโหลดรายการ...</div>
        ) : filtered.length === 0 ? (
          <div className="p-6 text-sm text-muted">ไม่มีรายการรออนุมัติ</div>
        ) : (
          <div className="divide-y divide-gray-100">
            {filtered.map((item) => (
              <div key={item.approvalId} className="flex flex-wrap items-center justify-between gap-4 p-4">
                <div>
                  <Link href={`/admin/users/${encodeURIComponent(item.userId)}`} className="font-semibold text-ink hover:text-teal">
                    {item.userDisplayName}
                  </Link>
                  <div className="mt-0.5 text-sm text-muted">{item.courseTitle}</div>
                  <div className="mt-1 text-xs text-muted">
                    ผ่านเงื่อนไขเมื่อ {new Date(item.eligibleAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void approve(item.approvalId)}
                  disabled={approvingId === item.approvalId}
                  className="rounded-lg bg-teal px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {approvingId === item.approvalId ? "กำลังอนุมัติ..." : "อนุมัติและออกใบประกาศ"}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
