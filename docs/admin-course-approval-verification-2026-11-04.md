# ผลตรวจ Admin อนุมัติวิชาตนเอง

วันที่: 4 พฤศจิกายน 2569

## สถานะ

แก้โค้ดใน workspace แล้ว ยังไม่ commit/push/deploy และไม่มีการอนุมัติหรือเผยแพร่วิชาจริง ขอบเขตตามแบบที่ผู้ใช้ยืนยัน: Admin ที่ได้รับมอบหมายตรวจวิชาตนเองได้ เกณฑ์ checklist/actor/audit/immutable review และ release gates อื่นคงเดิม

## หลักฐานทดสอบสุดท้าย

- Parent รัน backend เฉพาะ content-review service/controller, course readiness และ course revision: 4 suites, 49 tests ผ่าน, exit 0
- Parent รัน ContentReviewStep: 4 tests ผ่าน, exit 0
- Backend และ frontend typecheck: ผ่าน exit 0
- Full backend บนโค้ดสุดท้าย: 58 suites ผ่าน, 3 suites ไม่ผ่าน; 335 tests ผ่าน, 4 tests ไม่ผ่าน
  - BulkImportService spec สร้าง service ด้วย 6 arguments แต่ constructor ต้องการ 7
  - EnrollmentsController identity boundary 2 tests คาด service arguments ไม่รวม boolean ที่ส่งจริง
  - CoursesController Catalog target context 2 tests คาด service arguments ไม่รวม boolean ที่ส่งจริง
- Full frontend จำกัด 2 workers บนโค้ดสุดท้าย: 66 files ผ่าน, 1 file ไม่ผ่าน; 260 tests ผ่าน, 1 timeout ที่ CertificatesPage normal mode
- Parent ทดสอบ CertificatesPage แยกหลัง full run: 3 tests ผ่าน, exit 0, กรณีที่ timeout ใช้ 420ms ผลนี้ชี้ว่า timeout ขึ้นกับสภาพการรัน แต่ไม่ได้เปลี่ยนผล full-suite ว่ายังไม่ green
- git diff --check ไม่พบ whitespace error

## Independent code review

ไม่พบช่องทางข้าม role/assignment/marker ในขอบเขตที่ตรวจ ปิดข้อพบให้ completed history ใช้ reviewedBy จริง พร้อม RED→GREEN 2 ทิศทาง เพิ่มกรณี revision creator/reviewer ตรงกันแต่ submitter ต่างกันและ marker มี/ไม่มี และตรวจว่า independent approval ใหม่ได้รับ marker จริง

## Rulings ที่ตัดสินระหว่างทำ

- เปลี่ยนนโยบายสำหรับบัญชี Admin จริงตามคำสั่งผู้ใช้ ไม่อนุญาต agent ปลอมการอนุมัติ ความเสี่ยงคือเป็นการลดการแยกหน้าที่สองคนโดยเจตนาตามนโยบายใหม่
- ใช้ server-owned reserved marker ใน JSONB เดิมแทน migration ป้องกันการยก self-review เก่าให้ผ่านย้อนหลัง ต้องรักษาการปฏิเสธ reserved keys จาก client ทุกช่องทาง
- สร้าง marker ให้ผล passed ใหม่ทุกครั้ง เพราะผู้สร้าง revision อาจต่างจากผู้ส่งตรวจจริง marker จึงเป็นหลักฐานนโยบาย ไม่ใช่ป้าย self-review
- บันทึกผู้ส่งตรวจ revision จาก authenticated actor ไม่ใช้ createdBy แทน เพื่อไม่สวมชื่อผู้สร้าง
- ถือการแสดงป้ายประวัติจาก reviewer ที่มอบหมายแทน actual reviewer เป็นข้อสำคัญด้าน audit และแก้พร้อมทดสอบ รวมถึงแยกทดสอบเงื่อนไข creator ของ revision ให้ชัด
- ไม่เดาการจับคู่ legacy owner ชื่อ admin กับ UUID ซึ่งอาจทำให้ UI ไม่รู้ว่าเป็นคนเดียวกัน ต้องใช้ข้อมูลจับคู่ที่เชื่อถือได้ก่อนแก้ประวัติ
- ไม่แก้ test failures ของโมดูลอื่น ไม่ commit ใน dirty worktree และไม่ deploy โดยอัตโนมัติ

## สิ่งที่ไม่ได้รับรอง

ไม่ได้ทดสอบ Keycloak/HTTP/browser จริง ไม่มีการเปลี่ยนฐานข้อมูลหรือ Production ไม่รับรอง normalization ของ historical owner/reviewer aliases หรือ atomicity ของ concurrent reviews ซึ่งใช้รูปแบบเดิม นโยบายใหม่ไม่ทำให้ NLG-VP217 ผ่านด้านแหล่งอ้างอิง/ทักษะ/assessment/release โดยอัตโนมัติ

## ขั้นถัดไป

แก้ baseline test drift 3 ชุด backend และทำ full suite ให้ green จากนั้นขอคำสั่ง commit/build/deploy พร้อม backup/restore และ rollback image ตามกฎโครงการ คง worktree และหลักฐานไว้ ไม่ merge หรือเผยแพร่จากผลทดสอบเฉพาะจุด

## ผลปิดงานทดสอบเพิ่มเติม 4 พฤศจิกายน 2569

ส่วนนี้แทนสถานะทดสอบและขั้นถัดไปข้างต้น โดยเก็บผลรอบก่อนเป็นประวัติหลักฐาน

- แก้เฉพาะ test drift ใน EnrollmentsController, CoursesController และ BulkImportService fixtures ไม่เปลี่ยน application code ในรอบนี้
- เพิ่มการตรวจ Admin self-context ทั้ง implicit/explicit และ Manager ไม่ได้ bypass; ไม่ลดความเข้มของ assertions
- ยืนยัน RED ก่อนแก้: 3 suites ไม่ผ่าน และ GREEN หลังแก้: 3 suites / 15 tests ผ่าน
- Full backend: 61 suites / 347 tests ผ่าน, exit 0
- Full frontend แบบ worker เดียวและไม่รันไฟล์ขนาน: 67 files / 261 tests ผ่าน, exit 0; ไม่มี timeout ในรอบนี้ โดยไม่เพิ่ม timeout หรือข้าม tests
- Backend TypeScript, frontend route type generation และ frontend TypeScript ผ่านทั้งหมด, exit 0
- Sequential verification harness จบ exit 0; logs อยู่ที่ tmp/test-closeout-{backend-full,frontend-full,backend-types,frontend-route-types,frontend-types}.log
- ผู้ตรวจอิสระตรวจ diff ของ 3 ไฟล์ทดสอบเทียบ controller/service จริง ไม่พบ Critical/Important/Minor และไม่มี assertions ที่อ่อนลง
- ยังไม่ commit/push/build/deploy และไม่มีการอนุมัติหรือเผยแพร่วิชาจริง ผลนี้ไม่ใช่ HTTP/browser/production verification

ขั้นถัดไป: ตรวจขอบเขต diff และแยก changes ที่เกี่ยวข้องเพื่อ commit จากนั้นเตรียม build, backup/restore verification และ rollback ก่อน deploy ตามคำสั่งผู้ใช้ การตรวจและอนุมัติวิชาโดย Admin จริงยังต้องดำเนินการหลัง deploy และ release gates อื่นยังคงเดิม
