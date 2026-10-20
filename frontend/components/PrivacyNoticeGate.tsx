"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { PRIVACY_NOTICE_CONTROLLER_NAME, PRIVACY_NOTICE_VERSION } from "@/lib/privacyNotice";

export { PRIVACY_NOTICE_VERSION } from "@/lib/privacyNotice";

type GateStatus = "checking" | "required" | "acknowledged";

function isCurrentAcknowledgement(record: unknown): boolean {
  if (!record || typeof record !== "object") return false;
  const value = record as Record<string, unknown>;
  return value.granted === true &&
    value.recordType === "privacy_notice_acknowledgement" &&
    value.noticeVersion === PRIVACY_NOTICE_VERSION;
}

export function PrivacyNoticeGate() {
  const [status, setStatus] = useState<GateStatus>("checking");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gateRef = useRef<HTMLDivElement>(null);
  const acknowledgeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    api.pdpa.getMyConsent().then((record) => {
      if (active) {
        setStatus(isCurrentAcknowledgement(record) ? "acknowledged" : "required");
      }
    }).catch(() => { if (active) setStatus("required"); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (status === "acknowledged") return;
    const gate = gateRef.current;
    const parent = gate?.parentElement;
    if (!gate || !parent) return;

    const siblings = Array.from(parent.children).filter((element) => element !== gate);
    const previous = siblings.map((element) => ({
      element,
      inert: element.hasAttribute("inert"),
      ariaHidden: element.getAttribute("aria-hidden"),
    }));
    siblings.forEach((element) => {
      element.setAttribute("inert", "");
      element.setAttribute("aria-hidden", "true");
    });
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (status === "required") acknowledgeButtonRef.current?.focus();

    return () => {
      previous.forEach(({ element, inert, ariaHidden }) => {
        if (!inert) element.removeAttribute("inert");
        if (ariaHidden === null) element.removeAttribute("aria-hidden");
        else element.setAttribute("aria-hidden", ariaHidden);
      });
      document.body.style.overflow = previousOverflow;
    };
  }, [status]);

  const acknowledge = async () => {
    setSaving(true);
    setError(null);
    try {
      const record = await api.pdpa.acknowledgePrivacyNotice(PRIVACY_NOTICE_VERSION);
      if (!isCurrentAcknowledgement(record)) {
        throw new Error("The server did not confirm the current privacy notice acknowledgement.");
      }
      setStatus("acknowledged");
    } catch (err) {
      setError(err instanceof Error ? err.message : "บันทึกการรับทราบไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  };

  if (status === "acknowledged") return null;
  return (
    <div
      ref={gateRef}
      data-privacy-gate
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-title"
      aria-busy={status === "checking"}
      onKeyDown={(event) => { if (event.key === "Escape") event.preventDefault(); }}
    >
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-3 flex items-center gap-2"><ShieldCheck className="text-teal" size={22} /><h2 id="privacy-title" className="text-lg font-bold text-ink">ประกาศความเป็นส่วนตัว</h2></div>
        {status === "checking" ? (
          <p className="text-sm leading-6 text-muted" role="status">กำลังตรวจสอบหลักฐานการรับทราบ...</p>
        ) : (
          <>
            <p className="text-sm leading-6 text-muted">Netka Academy ใช้ข้อมูลบัญชีองค์กร ประวัติการเรียน ผลการทดสอบ และกิจกรรมที่จำเป็น เพื่อจัดการการอบรม ออกใบประกาศ และรายงานผลตามหน้าที่ขององค์กร</p>
            <p className="mt-3 text-sm leading-6 text-muted">ผู้ควบคุมข้อมูลส่วนบุคคล: {PRIVACY_NOTICE_CONTROLLER_NAME}</p>
            <p className="mt-3 text-sm leading-6 text-muted">การกดปุ่มด้านล่างเป็นการยืนยันว่าได้อ่านประกาศฉบับ {PRIVACY_NOTICE_VERSION} แล้ว ไม่ใช่การให้ความยินยอมแบบเหมารวมสำหรับการประมวลผลทุกประเภท</p>
            <Link href="/privacy" target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-semibold text-teal underline">อ่านประกาศฉบับเต็ม</Link>
            {error && <p className="mt-3 text-sm text-red" role="alert">{error}</p>}
            <button ref={acknowledgeButtonRef} type="button" onClick={acknowledge} disabled={saving} className="mt-5 w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-white disabled:opacity-60">{saving ? "กำลังบันทึก..." : "รับทราบประกาศความเป็นส่วนตัว"}</button>
          </>
        )}
      </div>
    </div>
  );
}
