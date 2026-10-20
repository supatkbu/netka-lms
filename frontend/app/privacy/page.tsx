import Link from "next/link";
import { NetkaLogo } from "@/components/ui/NetkaLogo";
import {
  PRIVACY_NOTICE_CONTACT_LINES,
  PRIVACY_NOTICE_CONTROLLER,
  PRIVACY_NOTICE_DPO_CONTACT_NOTE,
  PRIVACY_NOTICE_DISPLAY_DATE,
  PRIVACY_NOTICE_LEGAL_STATUS,
  PRIVACY_NOTICE_RETENTION_PLACEHOLDER,
  PRIVACY_NOTICE_VERSION,
} from "@/lib/privacyNotice";

export default function PrivacyNoticePage() {
  return (
    <main className="min-h-screen bg-surface px-4 py-10 text-ink">
      <article className="mx-auto max-w-3xl rounded-2xl bg-white p-6 shadow-sm md:p-10">
        <NetkaLogo height={48} />
        <h1 className="mt-6 text-2xl font-bold">ประกาศความเป็นส่วนตัวสำหรับ Netka Academy</h1>
        <p className="mt-2 text-sm text-muted">ฉบับ {PRIVACY_NOTICE_VERSION} · วันที่ {PRIVACY_NOTICE_DISPLAY_DATE}</p>
        <aside className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-900" role="note">
          <strong>Document status: {PRIVACY_NOTICE_LEGAL_STATUS}</strong>
          <p>เอกสารนี้ยังไม่ใช่ Privacy Notice ฉบับอนุมัติสำหรับ Production จนกว่าจะมีชื่อผู้อนุมัติ วันที่ และหลักฐานการอนุมัติจาก Legal/DPO</p>
        </aside>
        <section className="mt-7 space-y-5 text-sm leading-7">
          <div><h2 className="font-bold">ผู้ควบคุมข้อมูลส่วนบุคคล</h2><p>{PRIVACY_NOTICE_CONTROLLER}</p></div>
          <div><h2 className="font-bold">ข้อมูลที่ประมวลผล</h2><p>ข้อมูลบัญชีองค์กร ชื่อ อีเมล แผนก ตำแหน่ง บทบาท ประวัติการลงทะเบียน ความคืบหน้าการเรียน ผลการทดสอบ งานที่ส่ง ใบประกาศ และบันทึกความปลอดภัยที่จำเป็น</p></div>
          <div><h2 className="font-bold">วัตถุประสงค์</h2><p>เพื่อยืนยันตัวตน จัดหลักสูตรและสิทธิ์การเข้าถึง ติดตามการอบรม ประเมินผล ออกใบประกาศ สนับสนุนผู้เรียน รักษาความมั่นคงปลอดภัย และจัดทำรายงานตามหน้าที่ขององค์กร</p></div>
          <div><h2 className="font-bold">ฐานการประมวลผล</h2><p>ใช้ฐานที่เหมาะสมกับแต่ละกิจกรรม เช่น การปฏิบัติตามสัญญาหรือหน้าที่ของนายจ้าง ประโยชน์โดยชอบด้วยกฎหมาย และหน้าที่ตามกฎหมาย โดยขอความยินยอมเฉพาะกิจกรรมที่จำเป็นต้องอาศัยความยินยอมจริง</p></div>
          <div><h2 className="font-bold">ผู้รับข้อมูลและผู้ให้บริการ</h2><p>ข้อมูลเข้าถึงได้เฉพาะผู้มีหน้าที่ตามสิทธิ์ และผู้ให้บริการที่องค์กรอนุมัติ ภายใต้ข้อตกลงและมาตรการคุ้มครองที่เหมาะสม</p></div>
          <div><h2 className="font-bold">ระยะเวลาเก็บรักษา</h2><p>{PRIVACY_NOTICE_RETENTION_PLACEHOLDER} เมื่อพ้นความจำเป็นจะลบ ทำลาย หรือทำให้ไม่สามารถระบุตัวบุคคลได้ตามกระบวนการที่อนุมัติ</p></div>
          <div><h2 className="font-bold">สิทธิของเจ้าของข้อมูล</h2><p>สามารถขอเข้าถึง แก้ไข คัดค้าน จำกัด ถอนความยินยอมเมื่อใช้ฐานความยินยอม หรือลบข้อมูลตามเงื่อนไขกฎหมาย ผ่านผู้ดูแลระบบหรือ DPO/ผู้ประสานงานที่องค์กรกำหนด</p></div>
          <div><h2 className="font-bold">ความมั่นคงปลอดภัย</h2><p>มีการควบคุมสิทธิ์ บันทึกการเข้าถึง การยืนยันตัวตนหลายปัจจัยสำหรับบัญชีสำคัญ การจำกัด session การสำรองข้อมูล และการเฝ้าระวังตามระดับความเสี่ยง</p></div>
          <div>
            <h2 className="font-bold">การติดต่อ</h2>
            {PRIVACY_NOTICE_CONTACT_LINES.map((line) => <p key={line}>{line}</p>)}
            <p className="text-muted">{PRIVACY_NOTICE_DPO_CONTACT_NOTE}</p>
          </div>
        </section>
        <Link href="/" className="mt-8 inline-block text-sm font-semibold text-teal underline">กลับเข้าสู่ระบบ</Link>
      </article>
    </main>
  );
}
