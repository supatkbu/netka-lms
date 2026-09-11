# 🔧 Netka Academy — รายการปรับปรุง UX (ตรวจจากโค้ดจริง)

**วันที่ตรวจสอบ:** 22 ก.ค. 2569
**ขอบเขต:** `frontend/` (Next.js App Router) — ทุก path/component ด้านล่างอ้างอิงไฟล์ที่มีอยู่จริงในโปรเจกต์นี้เท่านั้น

> เอกสารฉบับก่อนหน้าที่มีคนส่งมา (อ้าง `src/pages/Catalog.tsx`, `src/components/FilterBar.tsx` ฯลฯ) **ใช้ path แบบ Create-React-App ซึ่งไม่มีอยู่ในโปรเจกต์นี้เลย** (โปรเจกต์นี้เป็น Next.js App Router: หน้าอยู่ที่ `app/(app)/*`) และหลายข้อที่อ้างว่า "ยังไม่มี" จริงๆ **มีอยู่แล้วในโค้ด** — ดูหัวข้อ "ข้อที่เอกสารเดิมกล่าวผิด" ท้ายไฟล์

---

## 🎯 หมวด 1: Data Presentation

### 1.1 ตารางใน Dashboard/Executive ไม่มี Pagination (แต่ Catalog มีแล้ว)
**สถานะ: แก้แล้ว** — ทั้ง "รายวิชาที่ลงทะเบียนเรียนทั้งหมด" และ "รายวิชาที่ได้รับมอบหมาย" ใน `dashboard/page.tsx` มี `DASHBOARD_TABLE_PAGE_SIZE` + `TablePager` แล้ว (ยืนยันจากโค้ดสด 10 ก.ย. 2569)
**ความรุนแรง:** 🟡 กลาง
**ยืนยันจากโค้ด (อัปเดต 4 ส.ค. 2569 — เดิม dashboard/page.tsx โดนแก้/รวมกับหน้า /path เดิม ทำให้เลขบรรทัดเก่าเพี้ยน แต่ปัญหายังจริงอยู่ที่ตำแหน่งใหม่):** `grep PAGE_SIZE` เจอเฉพาะใน [`app/(app)/catalog/page.tsx:52`](app/(app)/catalog/page.tsx#L52) (มี page state, slice, ปุ่มก่อนหน้า/ถัดไป ครบแล้ว) — แต่ "รายวิชาที่ลงทะเบียนเรียนทั้งหมด" ([`app/(app)/dashboard/page.tsx:616-659`](app/(app)/dashboard/page.tsx#L616-L659)) และ "รายวิชาที่ได้รับมอบหมาย" (`:661-732`) ยัง render ทั้ง array ด้วย `.map()` ตรงๆ ไม่มี slice/pagination เลย
**ผลกระทบ:** ถ้าจำนวนแถวโตขึ้น (เช่น รายวิชาในเส้นทางการเรียนรู้เยอะขึ้น) หน้าจะยาวและช้าลงเรื่อยๆ
**วิธีแก้:** ใช้ pattern เดียวกับ Catalog (page state + `slice((page-1)*SIZE, page*SIZE)`) — ไม่ต้องสร้าง component ใหม่ ก็อป pattern ที่มีอยู่แล้วในไฟล์เดียวกันของโปรเจกต์ไปใช้กับตารางอื่น

### 1.2 Executive Dashboard — 4 Filter ไม่มีปุ่ม "ล้างตัวกรอง"
**สถานะ: แก้แล้ว** — `executive/page.tsx` มีปุ่ม "ล้างตัวกรองทั้งหมด" (`clearFilters`) แล้ว (ยืนยันจากโค้ดสด 10 ก.ย. 2569)
**ความรุนแรง:** 🟡 กลาง
**ยืนยันจากโค้ด:** [`app/(app)/executive/page.tsx:209-231`](app/(app)/executive/page.tsx#L209-L231) มี select 4 ตัว (`dateRange`, `department`, `product`, `category`) — grep หาคำว่า clear/reset/ล้าง ในไฟล์นี้ **ไม่พบเลย**
**วิธีแก้:** เพิ่มปุ่ม "ล้างตัวกรองทั้งหมด" ข้าง select ทั้ง 4 ตัว ให้ตั้งค่ากลับเป็นค่าเริ่มต้นทีเดียว (ไม่จำเป็นต้องทำ chips ตามเอกสารเดิม — แค่ 1 ปุ่มก็พอสำหรับ 4 filter)

### 1.3 Discussion — Category เดียว ไม่มี Tag ย่อย
**ความรุนแรง:** 🟢 ต่ำ (ยังไม่เป็นปัญหาจริงตอนนี้)
**ยืนยันจากโค้ด:** [`components/discussion/DiscussionFeedView.tsx:48-52`](components/discussion/DiscussionFeedView.tsx#L48-L52) มี `activeCategoryId` (จาก API, ไดนามิก) + quick filter (`all/mine/following/kb`) + title search เท่านั้น ไม่มี tag/label ระดับรอง
**หมายเหตุ:** เป็นข้อสังเกตเชิงอนาคต ไม่ใช่บั๊ก — ควรตรวจจำนวนหมวดหมู่จริงในฐานข้อมูล (`discussion_category` table) ก่อนตัดสินใจว่าจำเป็นต้องมี tag เพิ่มหรือยัง

---

## 🎯 หมวด 2: UX/UI

### 2.1 Dashboard Tab ไม่มีคำอธิบาย/ไอคอนต่างกันชัดเจน
**สถานะ: แก้แล้ว** — ทั้ง 2 tab มี icon จาก `lucide-react` แล้ว (`LayoutGrid`/`Route`) (ยืนยันจากโค้ดสด 10 ก.ย. 2569)
**ความรุนแรง:** 🟢 ต่ำ
**ยืนยันจากโค้ด:** [`app/(app)/dashboard/page.tsx:391-403`](app/(app)/dashboard/page.tsx#L391-L403) — ปุ่ม 2 แท็บ "ภาพรวมของฉัน" / "เส้นทาง & ทักษะ" เป็นข้อความล้วน ไม่มี icon หรือ description ใต้ label (ต่างจาก Nav sidebar ใน `AppShell.tsx` ที่มี icon ทุกอันแล้ว)
**วิธีแก้:** เพิ่ม icon จาก `lucide-react` (ที่ใช้อยู่แล้วทั้งโปรเจกต์) หน้าแต่ละ label เช่น `<LayoutGrid size={14}/> ภาพรวมของฉัน`

### 2.2 Admin Sidebar — 9 เมนูไม่มีการจัดกลุ่ม
**สถานะ: แก้แล้ว** — `NAV_BY_ROLE.admin` เป็น array ของกลุ่มพร้อม section header แล้ว (6 กลุ่ม)
**ความรุนแรง:** 🟡 กลาง
**ยืนยันจากโค้ด:** [`components/AppShell.tsx:55-65`](components/AppShell.tsx#L55-L65) `NAV_BY_ROLE.admin` เป็น array แบน 9 รายการต่อกัน (สร้างรายวิชาใหม่, รายวิชาทั้งหมด, รีเซ็ต, ผู้ใช้, สิทธิ์, กระดาน 3 รายการ, ...) ไม่มี grouping/section header
**วิธีแก้:** เปลี่ยน `NAV_BY_ROLE.admin` จาก flat array เป็น array ของกลุ่ม (`{group: "จัดการรายวิชา", items: [...]}, {group: "ผู้ใช้และสิทธิ์", items:[...]}, {group: "กระดานสนทนา", items:[...]}`) แล้วให้ sidebar render เป็น section พร้อม header เล็กๆ คั่นแต่ละกลุ่ม — จุดแก้อยู่ที่ไฟล์เดียว (`AppShell.tsx`) ไม่ต้องแตะไฟล์อื่น

### 2.3 Certificate Empty State ไม่มีปุ่ม CTA
**สถานะ: แก้แล้ว** — มีลิงก์ "เลือกรายวิชาที่จะเรียน →" ไปหน้า `/catalog` แล้ว (ยืนยันจากโค้ดสด 10 ก.ย. 2569)
**ความรุนแรง:** 🟢 ต่ำ
**ยืนยันจากโค้ด:** [`app/(app)/certificates/page.tsx:67-70`](app/(app)/certificates/page.tsx#L67-L70) มีข้อความอธิบายแล้ว ("ยังไม่มีใบประกาศนียบัตร — ผ่านแบบทดสอบ...") แต่ไม่มีปุ่ม/ลิงก์ไปหน้า `/catalog`
**วิธีแก้:** เพิ่ม `<Link href="/catalog">เลือกรายวิชาที่จะเรียน →</Link>` ต่อท้ายข้อความเดิม

---

## 🎯 หมวด 3: Error Handling & Loading State

### 3.1 ไม่มี Loading Skeleton — ทุกหน้าใช้ข้อความล้วน
**สถานะ: แก้แล้ว** — สร้าง `components/ui/Skeleton.tsx` (`SkeletonCards`/`SkeletonRows`) ใช้ร่วมกันแล้วที่ admin/executive/manager
**ความรุนแรง:** 🟢 ต่ำ
**ยืนยันจากโค้ด:** grep หา `Skeleton` ทั่ว `app/` และ `components/` **ไม่พบเลยสักไฟล์** — ทุกหน้าที่ตรวจ (catalog, admin, executive) ใช้ `<div>กำลังโหลด...</div>` ธรรมดา
**วิธีแก้:** ไม่จำเป็นเร่งด่วน (ข้อความ loading ที่มีอยู่ชัดเจนพอใช้งานได้จริง) — ถ้าจะทำ ควรทำเป็น 1 shared component (`components/ui/Skeleton.tsx`) ใช้ร่วมกันทุกหน้า แทนที่จะเขียนซ้ำ

### 3.2 Error Handling เป็น pattern ซ้ำต่อหน้า ไม่มีจุดกลาง (ไม่ใช่ "ไม่มี error handling" ตามที่เอกสารเดิมอ้าง)
**สถานะ: แก้ครึ่งหนึ่งแล้ว** — สร้าง `hooks/useAsyncData.ts` ใช้ร่วมกันแล้วที่ admin/executive/manager (loading/error/data 3 state ในจุดเดียว) ส่วน error logging service (Sentry) ยังไม่มี — ต้องตัดสินใจระดับ infra กับทีมก่อน
**ความรุนแรง:** 🟡 กลาง
**ยืนยันจากโค้ด:** ทุกหน้าที่ตรวจ (`admin/page.tsx:73`, `executive/page.tsx`, `manager/page.tsx` ฯลฯ) มี `loadError` state + render ข้อความแดงอยู่แล้วจริง (`โหลดข้อมูลไม่สำเร็จ: {loadError}`) — **ใช้งานได้จริง ไม่ใช่ error หายเงียบ** แต่ทุกหน้าเขียน pattern นี้ซ้ำเอง ไม่มี hook/component กลาง และ**ไม่มี error logging service (Sentry หรืออื่นๆ)** เลยทั้งโปรเจกต์
**วิธีแก้:** สร้าง `useAsyncData` hook กลาง (loading/error/data 3 state) ให้ทุกหน้าเรียกใช้แทนเขียน `useState` 3 ตัว + `useEffect` ซ้ำเอง — ลด boilerplate ได้จริงเพราะ pattern เหมือนกันทุกหน้าที่ตรวจ ส่วนเรื่อง error logging service เป็นการตัดสินใจระดับ infra ต้องคุยกับทีมก่อนว่าจะใช้ของจริงหรือไม่

---

## 🎯 หมวด 4: Accessibility

### 4.1 aria-label ใช้ไม่ทั่วถึง (ไม่ใช่ "ไม่มีเลย")
**สถานะ: แก้เพิ่มแล้วบางส่วน (10 ก.ย. 2569)** — เพิ่ม aria-label ให้ icon-only button ในหน้า course builder (Upload/Quiz/Practical/FileVersionHistory/UploadVersionModal) และ skill-targets แล้ว ยังไม่ได้ไล่ตรวจทั่วทั้ง 74 ไฟล์ — แนะนำเพิ่ม ESLint rule `jsx-a11y/aria-label` บังคับตรวจตอน build ตามที่เอกสารเดิมเสนอ เพื่อจับส่วนที่เหลือแทนไล่มือ
**ความรุนแรง:** 🟡 กลาง
**ยืนยันจากโค้ด:** `grep -rl aria-label app components` เจอใน **12 จาก 74 ไฟล์ .tsx** — `AppShell.tsx` ทำไว้ดีแล้ว (ปุ่มเปิด/ปิดเมนู, ออกจากระบบ มี aria-label ครบ) แต่ icon-only button ในหน้าอื่นจำนวนมากไม่มี
**วิธีแก้:** ไล่ตรวจทุก `<button>` ที่มีแค่ icon ไม่มีข้อความ (ใช้ ESLint rule `jsx-a11y/aria-label` บังคับตรวจตอน build จะช่วยจับได้อัตโนมัติแทนไล่มือ)

---

## 🎯 หมวด 5: พบระหว่าง Proactive Sweep (4 ส.ค. 2569)

### 5.1 Backend มี route ให้ org-units/library management แต่ frontend ยังไม่มีหน้าเรียกใช้เลย
**สถานะ (10 ก.ย. 2569): ตรวจ scope แล้ว ใหญ่กว่าที่ประเมินไว้เดิมมาก ยังไม่ทำ รอ confirm ขอบเขตกับผู้ใช้ก่อน** — เช็คจริงพบ endpoint 21 ตัว (org-units: list/map get-patch/requirements get-post/case-studies get-post — `backend/src/org-structure/org-unit.module.ts`; library: products/documents CRUD+bulk/course-links/requirements CRUD/who-must-learn — `backend/src/library/library.controller.ts`) เท่ากับต้องสร้างหน้า admin CMS แยกอย่างน้อย 3-4 หน้า (org-unit map editor, requirements/case-studies editor, library document manager พร้อม upload, course-link/requirement manager) คนละขนาดกับ 4 ข้อ UX เล็กๆ ด้านบนที่แก้เสร็จในรอบเดียว — ไม่ควรสร้างมั่วโดยไม่รู้ field/กติกาทางธุรกิจจริงของแต่ละตาราง
**ความรุนแรง:** 🟢 ต่ำ (ไม่ใช่บั๊ก — ของเดิมทำงานปกติ แค่ backend ทำไว้ล่วงหน้าเกินหน้า UI)
**ยืนยันจากโค้ด:** `backend/src` มี route จริงและ map แล้ว: `/org-units`, `/org-units/map`, `/org-units/requirements`, `/org-units/case-studies`, `/library/documents`, `/library/course-links`, `/library/requirements` — แต่ `grep -rn "org-units\|library\." frontend/app frontend/components` เจอแค่ `api.library.listProducts()` ใน `components/QuestionBankView.tsx` เท่านั้น ที่เหลือไม่มี UI เรียกใช้เลยสักจุด (ทุก endpoint อื่นใน `lib/api.ts` มีหน้าเรียกใช้ครบ — ตรวจแล้วว่า cross-reference ทั้งไฟล์ตรงกัน 100%)
**หมายเหตุ:** ไม่ fix เอง เพราะเป็นฟีเจอร์ใหม่ทั้งหน้า (admin UI สำหรับจัดการ org-unit mapping/library requirements) ไม่ใช่บั๊กของที่มีอยู่ — ต้องยืนยัน scope กับผู้ใช้ก่อนตาม §5 ของ agent instructions

---

## 🔒 หมวด 6: พบระหว่างแก้ IDOR (11 ส.ค. 2569)

### 6.1 `profile.controller.ts` `GET /profile/:userId/feedback` ยังไม่มี ownership check
**สถานะ: แก้แล้ว (2026-08-14)** — เพิ่ม `canActOnBehalfOf` check เข้า `listFeedback` ด้วย pattern เดียวกับ route อื่น
ในไฟล์นี้แล้ว (`backend/src/profile/profile.controller.ts`) พร้อม regression test กัน IDOR กลับมาซ้ำ
(`backend/src/profile/profile.controller.spec.ts`)
**ความรุนแรง:** 🔴 สูง (IDOR class เดียวกับที่เพิ่งแก้ 10 จุดในรอบนี้)
**ยืนยันจากโค้ด:** `backend/src/profile/profile.controller.ts` — `listFeedback(@Param("userId") userId: string)` เรียก `this.service.listFeedback(userId)` ตรงๆ ไม่มีการเช็ค `canActOnBehalfOf` เหมือน route อื่นๆ ในไฟล์เดียวกัน (getSummary/getGoal/getReadiness/getCareerGoal/listDevelopmentPlan/listExternalLearning ทุกตัวมี pattern นี้แล้วหลังรอบแก้นี้) ผู้ใช้ที่ login แล้วสามารถส่ง userId ของคนอื่นแล้วอ่าน feedback (คำติชมจากหัวหน้า/mentor) ของคนนั้นได้
**หมายเหตุ:** ไม่ได้อยู่ใน 10 จุดที่ audit รอบนี้ระบุมา จึงไม่ได้แก้ไปพร้อมกัน (นอก scope ที่ได้รับมอบหมาย) — แนะนำแก้ด้วย pattern เดียวกันทันที: `if (!(await this.service.canActOnBehalfOf(req.user?.sub, req.user?.roles, userId))) throw new ForbiddenException(...)`

---

## 🔒 หมวด 7: พบระหว่างสร้าง PDPA DSR Audit Trail (17 ส.ค. 2569)

### 7.1 PDPA (`/pdpa/*`) ยังไม่มีหน้า frontend เลย — เป็น backend-only API
**สถานะ: แก้แล้ว (10 ก.ย. 2569)** — สร้าง 2 หน้าตามที่แนะนำไว้: (1) `/settings/privacy` หน้าพนักงาน "สิทธิ PDPA ของฉัน" (ยื่นคำขอ access/erasure/rectification + ดูสถานะ/checklist ของตัวเอง ผ่าน `POST /pdpa/requests` + `GET /pdpa/requests/mine`) ลิงก์เข้าจาก `/settings/account`, (2) `/admin/pdpa-requests` หน้าแอดมิน "คิวคำขอ PDPA" (list + filter สถานะ + จัดการ checklist/resolution note/status + ดาวน์โหลด export ผ่าน `GET/PATCH /pdpa/requests`, `GET /pdpa/requests/:id/export`) เพิ่มเมนูใน AppShell แล้ว
**ความรุนแรง:** 🟡 กลาง (ไม่ใช่บั๊ก แต่เป็น gap ที่ทำให้ฟีเจอร์ใช้งานจริงไม่ได้)
**ยืนยันจากโค้ด:** `backend/src/pdpa/pdpa.module.ts` เคยถูกย้ายไปไว้ที่ `backend/_removed/pdpa/` (นอก build path) ตั้งแต่ 10 ส.ค. 2569 — คืนกลับมาใช้งานจริงแล้วรอบนี้ (ดู `app.module.ts`) พร้อม audit trail เต็มรูปแบบ (`dsr_audit_logs`, `pii_access_logs`) แต่ `grep -rn "pdpa" frontend/` **ไม่พบไฟล์ไหนอ้างถึงเลยแม้แต่ไฟล์เดียว** — พนักงานไม่มีหน้าไหนให้ยื่นคำขอใช้สิทธิ PDPA (access/erasure/rectification) และแอดมินไม่มีหน้าคิวจัดการคำขอ ทั้งที่ backend รองรับครบแล้ว (`POST/GET /pdpa/consent`, `POST/GET /pdpa/requests`, `GET /pdpa/requests/:id`, `GET /pdpa/requests/:id/export`, `PATCH /pdpa/requests/:id`)
**วิธีแก้ที่แนะนำ:** สร้าง 2 หน้าใหม่ — (1) หน้าพนักงาน "สิทธิ PDPA ของฉัน" (ยื่นคำขอ + ดูสถานะคำขอตัวเอง ผ่าน `requests/mine`), (2) หน้าแอดมิน "คิวคำขอ PDPA" (list + ดูรายละเอียด + export + จัดการสถานะ/checklist ผ่าน `requests`, `requests/:id`, `requests/:id/export`, `PATCH requests/:id`) — ต้อง confirm scope กับผู้ใช้ก่อนตาม §5 ของ agent instructions เพราะเป็นฟีเจอร์ใหม่ทั้งหน้า ไม่ใช่บั๊กของที่มีอยู่
**หมายเหตุ:** งานรอบนี้ (audit trail) ทำเฉพาะฝั่ง backend ตามที่ได้รับมอบหมาย — การต่อ frontend ไม่ได้อยู่ใน scope

---

## 🔒 หมวด 8: พบระหว่างตาม "วิดีโอไม่ขึ้นเลย" หลัง reset+withdraw+reenroll (18 ส.ค. 2569)

### 8.1 `<video>` ใน Lesson Player ไม่มี `onError` เลย — media load ล้มเหลวแบบเงียบ (แก้แล้ว)
**ความรุนแรง:** 🟠 สูง (silent failure ที่หน้าตาเหมือนกับบั๊กที่เพิ่งแก้ไปเมื่อวานพอดี)
**ยืนยันจากโค้ด:** `learning/[id]/page.tsx` — การแก้ก่อนหน้า (log-104, 17 ส.ค.) เพิ่ม `videoUrlLoading`/`videoUrlError` ให้ **การ fetch presigned URL** เท่านั้น แต่พอ fetch สำเร็จแล้ว (videoUrl ถูก set) โค้ดส่งต่อให้ `<video src={videoUrl}>` ตรงๆ โดยไม่มี `onError` เลยแม้แต่จุดเดียว — ทดสอบ live reproduction จริงของ sequence "admin reset chapters → withdraw → re-enroll" บน courseId 72 ผ่าน backend โดยตรง (ได้ Bearer token จริงจาก sso-smoke-test ผ่าน `scripts/test-sso-smoke.ps1` flow) ยืนยันว่า chain ทั้งหมด (chapters→lessons→content-files/by-course→chapters/progress→lessons/progress→presigned-url) คืนค่าถูกต้อง 100% รวมถึง lesson "01-1 Privacy Concept" (`bf7a1d30-...`) มีไฟล์ Video จริง (`fb48b72a-2090-41f3-a194-121c75322855`) presigned-url คืน 200 ปกติ — สรุปว่า data/access layer ไม่ใช่สาเหตุ (ตัดความเป็นไปได้ที่ dispatch ขอให้เช็คทิ้งไปแล้ว) แต่ถ้าการโหลดวิดีโอจริงจาก URL ที่ได้ล้มเหลว (MinIO สะดุดชั่วคราว, URL หมดอายุพอดีตอนโหลด, ผู้ใช้อยู่นอก localhost ที่ URL เข้าถึงได้ ฯลฯ) หน้าจะว่างเปล่าเงียบๆ เหมือนเดิมทุกประการ — ไม่มี loading spinner ไม่มี error message เพราะ React ไม่รู้เลยว่า `<video>` ล้มเหลว
**แก้แล้ว:** เพิ่ม `handleVideoError` (`onError` บน `<video>`) อ่าน `MediaError.code` (1-4) แปลเป็นข้อความไทยที่เข้าใจได้ แล้วเซ็ต `videoUrlError` (เข้า UI error state เดิมที่มีปุ่ม "ลองใหม่" อยู่แล้วจาก log-104) — ปุ่มลองใหม่จะขอ presigned URL **ใหม่** ไม่ใช่ retry URL เดิมที่เสียไปแล้ว
**ยืนยันแล้ว 100% (18 ส.ค. 2569, follow-up session):** ดู 8.4 — สาเหตุจริงคือ CSP `media-src` ไม่ใช่แค่ "ไม่มี onError" การแก้ข้อนี้ (onError) ยังถูกต้อง/มีประโยชน์อยู่ (ทำให้ future failure โหมดอื่นๆ ไม่เงียบอีกต่อไป) แต่**ไม่ใช่สาเหตุของบั๊กที่ผู้ใช้รายงานจริง** — วิดีโอ 01-1 ยังเล่นไม่ได้ต่อหลัง fix นี้ ต้องรอ 8.4

### 8.2 ไม่มี `error.tsx` ที่ไหนในแอปเลยแม้แต่ไฟล์เดียว
**ความรุนแรง:** 🟡 กลาง (พบระหว่างทาง ไม่ได้แก้)
**ยืนยันจากโค้ด:** `find frontend/app -iname "error.tsx"` ว่างเปล่าทั้งโปรเจกต์ — ถ้า component ไหนก็ตาม throw ระหว่าง render (ไม่ใช่แค่หน้านี้) จะไม่มี error boundary จับเลยสักที่ ผลลัพธ์ขึ้นกับ Next.js runtime แต่ไม่มีทางที่ผู้ใช้จะเห็นข้อความอธิบายอะไรเลย
**วิธีแก้ที่แนะนำ:** เพิ่ม `app/error.tsx` (global) อย่างน้อย 1 ไฟล์ที่ log อาการจริง (ไม่ใช่แค่ throw ทิ้งเงียบๆ)

### 8.3 `MINIO_PUBLIC_ENDPOINT` hardcode เป็น `localhost` — ความเสี่ยงเงียบถ้าเปิด LAN/ZeroTier อีกครั้ง
**ความรุนแรง:** 🟢 ต่ำตอนนี้ (deployment ปัจจุบัน localhost-only จริง ยืนยันจาก `docker-compose.yml` ports ทั้ง frontend (`127.0.0.1:3000:3000`) และ minio (`127.0.0.1:9000:9000`)) แต่มีประวัติจริงว่าเคยเปิด LAN ผ่าน ZeroTier (7 ส.ค. 2569) แล้ว revert กลับ (14 ส.ค. 2569) — Keycloak client's `allowed-origins` ใน JWT ปัจจุบันยังค้าง `172.24.109.228:3000` อยู่ (ไม่ได้ cleanup)
**ทำไมถึงเสี่ยง:** ถ้าเปิด LAN/ZeroTier อีกครั้งโดยลืมอัปเดต `MINIO_PUBLIC_ENDPOINT` **และ** `MINIO_ORIGIN` ใน `next.config.js`'s CSP (ดู 8.4 — คนละตัวแปรกัน ต้องอัปเดตพร้อมกัน) วิดีโอทุกตัวจากทุกบัญชีจะพังทันที
**หมายเหตุแก้ไข (18 ส.ค. 2569):** ประเมิน severity เดิมผิด — เขียนไว้ว่า "ต่ำตอนนี้...เป็นความเสี่ยงในอนาคตถ้าเปิด LAN" แต่จริงๆ แล้ว**บั๊กที่เกี่ยวข้องกำลังพังอยู่แล้วบน localhost-only เช่นกัน** เป็นคนละกลไกกัน (นี่คือเรื่อง network-reachability ถ้า host เปลี่ยน, ส่วน 8.4 คือ CSP origin-matching ที่พังอยู่แล้วแม้ host ไม่เปลี่ยนเลย) — ดู 8.4 สำหรับบั๊กจริงที่กำลังเกิดขึ้น

### 8.4 วิดีโอ Lesson Player เล่นไม่ได้จริง — สาเหตุคือ CSP `media-src` ไม่ครอบคลุม origin ของ presigned MinIO URL (แก้แล้ว, ยืนยันด้วย browser จริง)
**ความรุนแรง:** 🔴 วิกฤต — วิดีโอทุกคลิปในทุกคอร์สเล่นไม่ได้เลยสำหรับผู้เรียนทุกคน (ไม่ใช่แค่ courseId 72/lesson 01-1) ตั้งแต่ "Architecture fix (2026-08)" ที่เปลี่ยน `<video src>` จาก blob fetch มาเป็น presigned MinIO URL ตรงๆ
**อาการที่ผู้ใช้รายงาน:** วิดีโอ render ปกติ (controls, progress bar เดิมจาก DB ขึ้น "6% ดูแล้ว") แต่พื้นที่วิดีโอเป็นกล่องดำ ไม่เล่น ไม่มี error message ให้เห็น duration ค้างที่ 0:00
**ยืนยันสาเหตุจากโค้ด:** `frontend/next.config.js`'s CSP มี `media-src 'self' blob:` — ไม่มี origin ของ MinIO เลย — ในขณะที่ `learning/[id]/page.tsx` (บรรทัด ~1251) เซ็ต `<video src={videoUrl}>` โดย `videoUrl` มาจาก `api.content.getPresignedUrl()` ซึ่งชี้ตรงไปที่ `http://localhost:9000/...` (MinIO, คนละ origin จาก frontend `http://localhost:3000` — คนละ port = คนละ origin ตาม CSP) — คอมเมนต์เดิมใน `next.config.js` (ก่อนแก้) ยังอธิบาย architecture แบบเก่า ("nothing in the browser ever talks to MinIO directly") ซึ่งไม่ตรงกับโค้ดจริงอีกต่อไปตั้งแต่ Architecture fix เปลี่ยนมาใช้ presigned URL ตรง — ไม่มีใครอัปเดต CSP ตามตอนนั้น
**ทำไมการตรวจสอบก่อนหน้าทั้งหมดจับไม่ได้:** CSP บังคับใช้โดย browser engine เท่านั้น ไม่โผล่ในทุกช่องทางที่เคยเช็ค — DB (`published=true`, `video_watch_progress` row มีจริง), `curl`/`Invoke-WebRequest` ตรงไปที่ presigned URL (คืน 200/206 ปกติ, header ครบ `Accept-Ranges: bytes`), `ffprobe` ของไฟล์จริง (h264/aac ปกติ 100%, moov atom มีจริง แค่อยู่ท้ายไฟล์ไม่ใช่ faststart — ไม่ใช่สาเหตุ, MinIO serve Range request ได้ถูกต้องทุกตำแหน่ง) — ทุกชั้นเหล่านี้ผ่านหมด เพราะ CSP ไม่ใช่ปัญหาระดับ HTTP response เลย
**ยืนยันด้วย browser จริง (headless Chrome ผ่าน DevTools Protocol โดยตรง, ไม่ใช่ curl):**
- CSP เดิม (ก่อนแก้, `media-src 'self' blob:`) + URL presigned จริงของ lesson 01-1 → `video.error.code=4 (MEDIA_ERR_SRC_NOT_SUPPORTED)`, `"MEDIA_ELEMENT_ERROR: Media load rejected by URL safety check"`, Chrome security log: `"Loading media from 'http://localhost:9000/...' violates ... "media-src 'self' blob:". The action has been blocked."` — คือ 1:1 กับอาการที่ผู้ใช้รายงาน
- CSP ใหม่ (หลังแก้) + URL เดียวกัน → `loadedmetadata` ยิงจริง, `duration=402.922031` (ตรงกับ `ffprobe` เป๊ะ), `videoWidth=1280, videoHeight=720`, `readyState=4` — เล่นได้ปกติ
- เช็คซ้ำ lesson 01-8 (Privacy Principles, เพิ่ง publish จาก incident ก่อนหน้า) ด้วย browser จริงเช่นกัน → ผลเหมือนกัน (`duration=314.66` ตรงกับ ffprobe, เล่นได้)
**แก้แล้ว:** `frontend/next.config.js` เพิ่ม origin ของ MinIO เข้า `media-src` แบบ dynamic จาก `process.env.MINIO_PUBLIC_ENDPOINT/PORT/USE_SSL` (อ่านตรงๆ server-side ใน `headers()`, ไม่ใช่ build-time `NEXT_PUBLIC_*` เพราะไม่จำเป็นต้องอยู่ใน client bundle) — ตัวแปรชื่อเดียวกับที่ backend ใช้ sign presigned URL อยู่แล้ว (`minio.client.ts`'s `publicClient`) เพื่อไม่ต้อง sync คนละที่; `docker-compose.yml` เพิ่ม `environment:` block เดียวกันให้ service `frontend` (เดิมมีแค่ที่ `backend`) Deploy แล้วด้วย `docker compose up -d --build frontend` (จำเป็นต้อง `--build` เพราะเป็น production build) — ยืนยัน CSP header จริงหลัง deploy มี `http://localhost:9000` ต่อท้าย `media-src` แล้ว
**ยังไม่ได้แก้ (ของเดิมจาก 8.2, เกี่ยวข้องกัน):** ถ้ามี CSP violation อื่นๆ ในอนาคต (เช่น host เปลี่ยนแล้วลืมอัปเดตตามที่ 8.3 เตือน) ผู้ใช้จะยังเห็นแค่ error message ทั่วไปจาก `handleVideoError` (8.1) ไม่ใช่ "CSP block" ตรงๆ — เป็น trade-off ที่ยอมรับได้ (Console ยังมี log ชัดเจนสำหรับคนตรวจ แค่ end-user ไม่เห็น)

---

## 🔒 หมวด 9: พบระหว่างแก้บั๊ก "ชื่อพนักงานแสดงเป็น UUID ดิบ" ในแดชบอร์ดหัวหน้างาน (25 ส.ค. 2569)

### 9.1 `TeamMembership.userDisplayName` เป็น denormalized snapshot ที่ไม่เคย sync กับ Keycloak — ว่างได้จริง แล้วทุกหน้าที่อ่านค่านี้ fallback ไปแสดง raw UUID (แก้แล้ว)
**ความรุนแรง:** 🟡 กลาง — ไม่กระทบข้อมูล แต่ทำให้แดชบอร์ดหัวหน้างานดูเหมือนระบบพัง (เห็น UUID แทนชื่อคน)
**สาเหตุจริง (ยืนยันจาก DB จริง + Keycloak จริง ไม่ใช่แค่อ่านโค้ด):** `team_membership` row ของ `userId = 14ca8ec8-ec4a-4f72-8af2-8691794368c2` (ทีมของ manager `61a1dad8-...`) มี `userDisplayName IS NULL` จริงในฐานข้อมูล — เกิดจาก `SupervisorAssignmentPanel.tsx`'s "กำหนดหัวหน้างาน" ฟอร์ม ที่ให้แอดมินพิมพ์ userId ตรงๆ ("พิมพ์ user id เอง") โดยไม่บังคับกรอกชื่อคู่กัน ค่าที่ save จึงว่างและไม่เคยถูกเติมย้อนหลัง — Keycloak เองมีชื่อจริงของ user คนนี้อยู่ (`สุพัฒน์ แตงอ่อน`, ยืนยันด้วยการเรียก Keycloak Admin API จริงจากใน container) แต่ `TeamService.listTeam()`/`withDeptPosition()` เดิมไม่เคย fallback ไปดึงจาก Keycloak เลย (ต่างจาก `listEmployees()` ที่ทำ live lookup อยู่แล้ว) ทุกหน้าฝั่ง frontend ที่อ่าน field นี้เขียน pattern `member.userDisplayName ?? member.userId` ซึ่ง `userId` คือ UUID ดิบ จึงโชว์ UUID แทนชื่อ
**แก้แล้ว:**
- Backend: `backend/src/team/team.service.ts`'s `withDeptPosition()` (ใช้ใน `listTeam()` → เป็นฐานให้ `getTeamDashboard()`'s `members`/`individualProgress`/`atRiskMembers`/alerts ทั้งหมด) เติมชื่อจริงจาก Keycloak เมื่อ `userDisplayName` ว่าง (เรียก `listAllUsers()` เฉพาะตอนมีแถวที่ต้องการจริงๆ เหมือน `listEmployees()`)
- Frontend: เพิ่ม `frontend/lib/displayName.ts`'s `safeDisplayName()`/`isUuidLike()` เป็น single source ของ "ห้ามโชว์ UUID เป็นชื่อ" ใช้แทน `?? someId` ทุกจุดใน `manager/page.tsx` (ช่องค้นหาทีม, ตารางความคืบหน้ารายบุคคล, dropdown เลือกพนักงานในฟอร์ม Feedback/Development Plan), `manager/members/page.tsx` ("พนักงานในทีม"), `manager/idp/page.tsx` ("แผนพัฒนา"), `components/manager/CreateGoalWizard.tsx`
- Regression guard: `backend/src/team/team.service.spec.ts` (3 เคสใหม่) + `frontend/lib/displayName.test.ts` (7 เคส) — ยืนยัน UUID ไม่มีทางหลุดออกมาเป็นชื่อ
**ยืนยันแล้ว:** unit test ผ่านทั้ง 2 ฝั่ง, `tsc --noEmit` สะอาดทั้ง frontend/backend, rebuild+restart backend/frontend container สำเร็จ กลับมา healthy, log ไม่มี error ใหม่, เช็ค DB จริงหลัง deploy ว่าแถวเดิมยังเป็น NULL เหมือนเดิม (แก้เป็น read-time enrichment ไม่ใช่ data migration) และ Keycloak Admin API คืนชื่อ `สุพัฒน์ แตงอ่อน` ตรงกับ userId นี้จริง — **ยังไม่ได้ยืนยันด้วยการเปิดเบราว์เซอร์จริง login เป็น manager คนนี้แล้วดูหน้าจอ** (ไม่มี browser tool ในเซสชันนี้) ต้องให้คนช่วย login ที่ `/manager`, `/manager/members`, `/manager/idp` แล้วเช็คว่าชื่อ "สุพัฒน์ แตงอ่อน" ขึ้นแทน UUID ในทั้ง 3+2 จุดจริง

### 9.2 จุดเดียวกันที่ "ไม่ได้แก้" เพราะอยู่นอกขอบเขตบั๊กที่รายงาน (พบระหว่างไล่ grep แต่ไม่ได้อยู่ใน scope ที่ขอ)
**สถานะ (11 ก.ย. 2569): `reports/page.tsx`/`coaching/page.tsx` แก้แล้วก่อนหน้านี้ (คนละรอบ, ไม่มีใครมาอัปเดตข้อนี้) — เจอ+แก้จุดใหม่อีก 3 จุดที่หลุดเหมือนกันระหว่าง audit หน้าหัวหน้างาน 11 ก.ย.**
**ความรุนแรง:** 🟢 ต่ำ-กลาง (pattern เดียวกันเป๊ะ แค่คนละหน้า)
**ยืนยันจากโค้ด (11 ก.ย. 2569):**
- ~~`app/(app)/manager/reports/page.tsx`~~ / ~~`app/(app)/manager/coaching/page.tsx`~~ — ตรวจโค้ดสดแล้ว **ใช้ `safeDisplayName()` ทั่วทั้งไฟล์แล้วจริง** ไม่มี `?? userId` เหลือ — รายการเดิมในเอกสารนี้เพี้ยน (เขียนไว้ตอนยังไม่แก้ แล้วไม่มีใครตามอัปเดต)
- **จุดใหม่ที่เจอ+แก้แล้ววันนี้:** `app/(app)/manager/idp/page.tsx`'s `mentorOptions` (`it.mentorDisplayName ?? it.mentorId` → `safeDisplayName(it.mentorDisplayName)`), `app/(app)/manager/discussion-dashboard/page.tsx`'s `topAnswerers`/`repeatAskers` (`a.displayName ?? a.userId` ×2 → `safeDisplayName(a.displayName)`), `components/PracticalReviewQueueView.tsx` (ใช้ทั้งหน้า manager และ admin) — `attempt.userDisplayName || attempt.userId` → `safeDisplayName(attempt.userDisplayName)`
- **ยังไม่แก้ (นอก scope งานนี้ — เป็นหน้า executive/admin ไม่ใช่หัวหน้างาน):** `components/discussion/DiscussionInsightsOrgView.tsx:114` — `c.displayName ?? c.userId` เดียวกันเป๊ะ
- `TeamService.listManagers()` (`team.service.ts`) — ต่างจาก `listTeam()`/`listEmployees()` ตรงที่**ไม่ได้ผ่าน `withDeptPosition()` เลย** จึงยังไม่มี Keycloak fallback สำหรับ `managerDisplayName` — ถ้า manager คนไหนถูกสร้างแบบพิมพ์ userId ตรงๆ เหมือนกัน ก็จะเจอบั๊กเดียวกันฝั่ง "ชื่อหัวหน้างาน" (ใช้ใน `SupervisorAssignmentPanel`'s manager picker, `ManagerPreviewBanner`, `useEffectiveManagerId`) — ยังไม่แก้
**วิธีแก้ที่เหลือ (เมื่อมีเวลา):** แก้ `DiscussionInsightsOrgView.tsx:114` ด้วย `safeDisplayName()` เหมือนที่แก้ไปแล้ว และพิจารณาเติม Keycloak fallback ให้ `listManagers()` เหมือนที่เพิ่งเติมให้ `listTeam()`

### 9.4 `GET /practical/attempts/pending` และ `PATCH /practical/attempts/:id/review` ไม่มีการจำกัดขอบเขตทีมของหัวหน้างานเลย (พบระหว่าง audit หน้าหัวหน้างาน 11 ก.ย. 2569 — ยังไม่แก้ ต้องตัดสินใจ)
**ความรุนแรง:** 🟠 สูง — role-boundary leak ข้ามทีม/ข้ามทั้งองค์กร ไม่ใช่แค่ UI แสดงผิด
**ยืนยันจากโค้ด:** `backend/src/practical/practical.module.ts` — `@Get("attempts/pending")` (`@Roles("manager","admin")`) เรียก `service.listPendingAttempts()` ตรงๆ ซึ่ง query `attemptRepo.find({ where: { status: "submitted" } })` แบบไม่กรอง manager/ทีมเลย (ต่างจาก `team.controller.ts`/`profile.controller.ts` ทุกจุดที่มี `assertIsThisManager`/`canActOnBehalfOf` แล้ว) — หมายความว่าหัวหน้างานคนไหนก็ตามที่เข้าหน้า "ตรวจงานปฏิบัติ" (`/manager/practical-review`, ใช้ `PracticalReviewQueueView` เดียวกับ `/admin/practical-review`) จะเห็นงานส่งที่ "รอตรวจ" ของ**ทุกคนในทั้งบริษัท** ไม่ใช่แค่ทีมตัวเอง เช่นเดียวกัน `PATCH attempts/:id/review` (`review(id, dto, req.user?.sub)`) ก็ไม่เช็คว่าคนที่กด "ผ่าน/ไม่ผ่าน" เป็นหัวหน้างานจริงของเจ้าของงานชิ้นนั้นหรือไม่ — หัวหน้างานคนหนึ่งสามารถตัดสินผ่าน/ไม่ผ่านงานของพนักงานทีมอื่นได้จริง
**ทำไมยังไม่แก้เอง:** ต้องเพิ่ม dependency ใหม่ (`TeamService`/roster lookup) เข้า `PracticalController`/`PracticalService` แล้วกรอง `listPendingAttempts` ตาม `TeamMembership` ของผู้เรียก + เช็คสิทธิ์ใน `review()` เหมือน pattern ที่ทำไปแล้วในไฟล์อื่น — เป็นการเปลี่ยน business logic/query จริง ไม่ใช่ typo/label ระดับที่แก้เองได้ตามขอบเขตงานนี้
**วิธีแก้ที่แนะนำ:** (1) เพิ่ม `@Query("managerId")`/derive จาก `req.user.sub` ใน `attempts/pending`, กรองด้วย `TeamService.listTeam(managerId)`'s userId set ก่อนส่งกลับ (admin ยังเห็นทั้งหมดเหมือนเดิม) (2) ใน `review()` เพิ่มเช็คว่า `reviewerId` (ถ้าไม่ใช่ admin) ต้องมี `TeamMembership` ของ `attempt.userId` ชี้มาที่ตัวเอง ก่อนอนุญาตให้บันทึกผล — ตาม pattern `assertIsThisManager`/`canActOnBehalfOf` ที่ใช้อยู่แล้วทั้งโปรเจกต์

### 9.5 หน้าหัวหน้างานที่มีโค้ดจริง+ backend รองรับครบ แต่ไม่มีทางเข้าถึงได้จากเมนูเลย (พบระหว่าง audit 11 ก.ย. 2569 — ไม่ได้แก้ ต้องถามผู้ใช้ก่อน)
**ความรุนแรง:** 🟡 กลาง (ไม่ใช่บั๊ก — ของที่มีอยู่ทำงานได้จริง แค่ไม่มีใครหาเจอ)
**ยืนยันจากโค้ด:** `AppShell.tsx`'s `NAV_BY_ROLE.manager` มี 7 รายการ (แดชบอร์ดทีม/พนักงานในทีม/แผนพัฒนา/กระดานสนทนา/ข้อมูลเชิงลึกกระดานสนทนา/รายงาน/ตรวจงานปฏิบัติ) — `grep -rn "manager/announcements\|manager/coaching\|manager/settings" frontend/` ไม่เจอ link จากที่ไหนเลยแม้แต่จุดเดียว (ไม่ใช่แค่ nav แต่ไม่มีปุ่ม/ลิงก์แทรกในหน้าอื่นด้วย) ทั้งที่ 3 route นี้มีไฟล์จริงอยู่ใน `app/(app)/manager/`:
  - `manager/announcements/page.tsx` — ฟีเจอร์ "ประกาศ/ข่าวสารถึงทีม" (broadcast ถึงลูกทีมทั้งหมด, ขึ้นแจ้งเตือนจริง) เขียนสมบูรณ์ เรียก `api.announcements.mine()`/`.create()` จริง, backend module (`AnnouncementsModule`) registered ใน `app.module.ts` แล้ว จริง — เป็นฟีเจอร์ที่ใช้งานได้ทันทีถ้ามีทางเข้า
  - `manager/coaching/page.tsx` — ฟีเจอร์ "โค้ชชิ่งและฟีดแบ็ก" (ส่ง Feedback + ดูประวัติ) ก็ใช้งานได้จริงเช่นกัน แต่เนื้อหาซ้ำกับส่วน "ให้ Feedback / มอบหมายเป้าหมายพัฒนา" ที่ฝังอยู่ท้ายหน้า `/manager` (แดชบอร์ดทีม) อยู่แล้ว — ไม่ชัดว่าเป็นของที่ตั้งใจแทนที่กัน (เดิมเป็นหน้าเดี่ยว แล้วย้าย logic ไปฝังในแดชบอร์ดแทน) หรือทั้งคู่ตั้งใจให้อยู่คู่กัน
  - `manager/settings/page.tsx` — เป็น disclosed placeholder ตั้งใจ (มีคอมเมนต์ในไฟล์บอกชัดว่า "ยังไม่มีการตั้งค่าจริง แสดงไว้เพื่อให้ตรงกับโครงสร้างเมนูที่ออกแบบไว้") ไม่ใช่ของที่หลุดเข้ามาแบบ 2 อันแรก
**ทำไมไม่แก้เอง:** เพิ่ม nav item เดียวเป็นการเปลี่ยน scope เมนูที่หัวหน้างานทุกคนเห็น (ไม่ใช่ typo/label) และกรณี `coaching` มีความเป็นไปได้ว่าเป็น dead code ที่ถูกแทนที่แล้วโดยตั้งใจ ลบ/เพิ่มออกไปเองอาจผิดเจตนาเดิม — ต้องถามผู้ใช้ก่อนว่า (1) จะเพิ่ม "ประกาศ/ข่าวสารถึงทีม" เข้าเมนูจริงไหม (2) หน้า `coaching` ตั้งใจเก็บไว้คู่กับส่วน feedback ในแดชบอร์ดหรือควร rename เป็น `_coaching` (ตาม convention เก็บไว้เผื่อ rollback)

---

## 📊 สรุปลำดับความสำคัญ (เฉพาะข้อที่ยืนยันจริงแล้ว)

| ลำดับ | ความรุนแรง | ปัญหา | ไฟล์ | Effort |
|---|---|---|---|---|
| 1 | 🟡 กลาง | Pagination ตาราง Dashboard | `dashboard/page.tsx` | ต่ำ (มี pattern ให้ก็อปจาก catalog แล้ว) |
| 2 | 🟡 กลาง | Admin sidebar grouping | `AppShell.tsx` | ต่ำ-กลาง |
| 3 | 🟡 กลาง | Executive filter — ปุ่มล้างตัวกรอง | `executive/page.tsx` | ต่ำ |
| 4 | 🟡 กลาง | `useAsyncData` hook กลาง | ทุกหน้าที่มี `loadError` | กลาง (refactor หลายไฟล์) |
| 5 | 🟡 กลาง | aria-label ให้ icon-only buttons | ทั่วโปรเจกต์ | กลาง (ไล่ตรวจ) |
| 6 | 🟢 ต่ำ | Dashboard tab icon/description | `dashboard/page.tsx` | ต่ำ |
| 7 | 🟢 ต่ำ | Certificate empty state CTA | `certificates/page.tsx` | ต่ำ |
| 8 | 🟢 ต่ำ | Loading Skeleton component | ทั่วโปรเจกต์ | กลาง |

---

### 9.3 Certificate approval-gate (2026-08-26) — "แจ้งผู้เรียนเมื่อได้รับใบประกาศนียบัตร" ไม่ได้เชื่อมกับ flow อนุมัติใหม่
**ความรุนแรง:** 🟢 ต่ำ (ไม่กระทบความถูกต้อง/ความปลอดภัยของฟีเจอร์หลัก แค่ไม่มี notification)
**บริบท:** งานเปลี่ยน certificate issuance ให้เป็น admin-approval-gated (`backend/src/certificates/certificate-approval.entity.ts`, `CertificatesService.recordPendingApproval`/`.approve()`) ตั้งใจจะให้ `CertificatesService.approve()` เรียก `NotificationsService.notifyCertificateIssued()` ทันทีหลัง `issue()` จริง (จุดเดียวที่ยังเหลือที่เคย issue ทันที) แต่ลองเพิ่ม `NotificationsModule` เข้า `CertificatesModule`'s imports แล้ว **backend boot crash จริง** (`UndefinedModuleException` แล้วตามด้วย `UndefinedDependencyException` แม้ใส่ `forwardRef()` ที่ทั้งสองฝั่งแล้ว) เพราะเกิด module-load cycle 4 โมดูล: `TeamModule -> ContentModule -> CertificatesModule -> NotificationsModule -> TeamModule` (`TeamModule`/`ContentModule` import กันแบบ plain อยู่แล้วก่อนหน้านี้ — ดูคอมเมนต์เดิมใน `content.module.ts` ที่เคยเช็ค circularity ไว้ตอน import `CertificatesModule` เข้ามา) การจะแก้ให้ครบต้องใส่ `forwardRef()` เพิ่มในไฟล์ `content.module.ts`/`team.module.ts` ด้วย ซึ่งอยู่นอกขอบเขตงานนี้ (งานนี้ scope แค่ quiz/certificates/practical/admin-users-profile) จึงถอย - ตัดการเรียก notification ออกจาก `approve()` ทั้งหมด (ดูคอมเมนต์หัวไฟล์ `certificates.module.ts`)
**ผลกระทบจริง:** ผู้เรียนจะไม่เห็น notification bell แจ้ง "ได้รับใบประกาศนียบัตรแล้ว" ตอนแอดมินกดอนุมัติ — ต้องเข้าไปเช็คหน้า "ใบประกาศนียบัตรของฉัน" เอง ฟีเจอร์หลัก (การอนุมัติ/มองเห็น/ดาวน์โหลด/revoke) ทำงานถูกต้องครบทุกกรณีที่ทดสอบแล้ว (unit test 41 suites/204 test ผ่านหมด)
**วิธีแก้ (เมื่อมีเวลา/คนที่ดูแล content+team module อยู่ว่าง):**
1. เพิ่ม `forwardRef(() => TeamModule)` ใน `content.module.ts` (หรือ `forwardRef(() => ContentModule)` ใน `team.module.ts`) ให้ครบทุก edge ของ cycle แล้วลอง import `NotificationsModule` เข้า `CertificatesModule` อีกครั้ง, หรือ
2. เปลี่ยนมาใช้ `@nestjs/event-emitter` (decouple การแจ้งเตือนออกจาก module graph ไปเลย ไม่ต้อง forwardRef อะไรเพิ่ม) — เป็นแนวทางที่ทนกับ module graph ที่ซับซ้อนขึ้นเรื่อยๆ ของโปรเจกต์นี้ได้ดีกว่าในระยะยาว

## 🔒 หมวด 10: พบระหว่าง Proactive Sweep หลัง Keycloak/SSO overhaul + video-progress fix + NDPP1400 launch (2 ก.ย. 2569)

### 10.1 `LegacyLearningView.tsx` — 1 ใน 3 จุดที่เรียก `flushWatchProgress` ยังไม่ได้ใช้ guard ใหม่ (แก้แล้ว)
**ความรุนแรง:** 🟢 ต่ำ (backend's `Number.isFinite` guard ใน `ContentService.recordWatchProgress` กันไม่ให้ค่าเสียถูกบันทึกอยู่แล้ว จึงไม่ทำให้ watchPercent พังจริง แต่ขัดกับคอมเมนต์ที่บอกว่า "ปิดรูรั่วจากทั้งสองฝั่ง")
**บริบท:** งาน fix `video.duration` เป็น `Infinity` (courseId 76, "02-1 PDPA", 2026-09-02) เพิ่ม helper `safeDuration()` และเรียกใช้ที่จุด `flushWatchProgress` 2 ใน 3 จุด (บรรทัด ~872 และ ~928 เดิม) แต่จุดที่ 3 — cleanup function ตอนสลับ Lesson/unmount (บรรทัด ~674 เดิม ในกรอบ `useEffect` ที่แยกกันคนละที่ในไฟล์) — ยังใช้ pattern เดิม `video.duration || undefined` ซึ่งไม่ดัก `Infinity` (เป็น pattern เดียวกับที่คอมเมนต์บอกว่าเป็นต้นเหตุบั๊ก)
**แก้แล้ว:** เปลี่ยนจุดที่ 3 ให้เรียก `safeDuration(video.duration)` เหมือน 2 จุดที่เหลือ — ตรวจแล้วด้วย `npx tsc --noEmit` (ทั้งโปรเจกต์ผ่าน ไม่มี error) และ `grep` ยืนยันไม่เหลือ `video.duration || undefined` ใน active route ไหนอีก (ไฟล์ backup `.CURRENTPROD`/`.PRODCOPY` ใน `learning/[id]/` ที่ยังมี pattern เดิมอยู่ไม่ใช่ route จริง — `page.tsx` ตัวจริงเรียก `LegacyLearningView` เท่านั้น)
**ยังไม่ได้ทำ:** rebuild+restart local frontend (`docker compose up -d --build frontend`) เพื่อให้เห็นผลจริงในเครื่อง dev นี้, และ rebuild+redeploy image บน production Swarm (`nks-lms-app`) ถ้าต้องการให้ fix นี้ไปอยู่ใน production ด้วย (ไม่ได้ทำในเซสชันนี้ — ไม่มีสิทธิ์ SSH/build เข้าถึง Swarm nodes)

### 10.2 `ContentService.recordWatchProgress` ไม่มี unit test เลย (พบระหว่างหา test ให้ item ข้างบน)
**ความรุนแรง:** 🟡 กลาง (ฟีเจอร์หลักของ video lesson progress ทั้งหมดพึ่งฟังก์ชันนี้ แต่ `content.service.spec.ts` มีแค่ `describe("ContentService#listLessons", ...)` เท่านั้น — ไม่มี test ครอบคลุม `recordWatchProgress` เลยแม้แต่เคสเดียว รวมถึง `Infinity`/non-finite duration guard ที่เพิ่งแก้ไปเมื่อ 2026-09-02 ก็ไม่มี regression test กันไว้)
**แนะนำ:** เพิ่ม `describe("ContentService#recordWatchProgress", ...)` อย่างน้อย 3 เคส: (1) durationSeconds ปกติคำนวณ watchPercent ถูกต้อง, (2) durationSeconds เป็น `Infinity`/0/negative ถูกปฏิเสธและ fallback ไปใช้ `existing?.durationSeconds` หรือ ContentFile's `videoDurationSeconds`, (3) `completionRule === "watch_percent"` แล้วถึง threshold เรียก `updateLessonProgress` จริง

### 10.3 `.secrets/sso-smoke.env` — เครดิต test account หมดอายุ/ถูกหมุนแล้ว (ของเดิม ไม่ใช่บั๊กใหม่)
**ความรุนแรง:** 🟢 ต่ำ (เป็น test tooling ไม่กระทบผู้ใช้จริง)
**บริบท:** รัน `scripts/test-sso-smoke.ps1` (full Authorization-Code-flow smoke test ของเดิมในโปรเจกต์ ใช้ยืนยัน username/password login แบบ end-to-end) กับ local stack แล้วเจอ Keycloak ตอบ "Invalid username or password." — ตรวจ mechanics ทั้งหมด (CSRF, redirect, form action, POST) ทำงานถูกต้องปกติทุกจุด ปัญหาอยู่ที่ตัวเครดิตเองเท่านั้น ตรงกับพฤติกรรมที่ตั้งใจของ `keycloak-expire-test-accounts.sh`/`keycloak-test-account-scheduler.sh` (หมุน/หมดอายุ test account เป็นระยะเพื่อความปลอดภัย) — ไม่เกี่ยวกับ SSO overhaul วันนี้
**แนะนำ:** ถ้าต้องการใช้ `test-sso-smoke.ps1`/`RUN_SSO_SMOKE=true` ต่อเนื่อง ให้รีเฟรชเครดิตใน `.secrets/sso-smoke.env` ให้ตรงกับรอบหมุนล่าสุดของ scheduler

### 10.4 NDPP1400 "14. Monitoring" (courseId 87) — ตรวจแบบ end-to-end ในเบราว์เซอร์จริงไม่ได้ในเซสชันนี้
**ความรุนแรง:** ไม่ทราบ (นี่คือ gap ของการตรวจ ไม่ใช่บั๊กที่ยืนยันแล้ว)
**บริบท:** เซสชันนี้ไม่มี browser tool (`mcp__Claude_Browser__*`) ให้ใช้จริง และ SSH เข้า production Swarm nodes (`nks-lms-*`) ถูก auto-mode classifier บล็อกไว้ ทำให้ตรวจได้แค่ (ก) source data ที่ใช้ตอนสร้างคอร์ส (`scripts/moodle-create-args.txt`, `scripts/ndpp-curriculum.json`) มีชื่อ/โครงสร้างตรงกับ "NDPP: 14. Monitoring" จริง และ (ข) production frontend/keycloak ยัง healthy ทั่วไปหลัง publish (ไม่มี error ใน login/discovery endpoint) — **ไม่ได้** คลิกเข้าไปดูเนื้อหา 14 บทเรียน/quiz/ข้อสอบจริงว่าเรนเดอร์ถูกต้องหรือไม่ ต้องมีคนที่มี browser tool หรือสิทธิ์ SSH เข้า production มา verify จุดนี้ต่อ

## ❌ ข้อที่เอกสารฉบับก่อนหน้ากล่าว "ผิด" (ของจริงมีอยู่แล้ว — อย่าทำซ้ำ)

| ข้อที่อ้างว่าเป็นปัญหา | สถานะจริงในโค้ด |
|---|---|
| "Course Prerequisites ไม่เห็นชัด ไม่มี visual indicator" | **มีแล้ว** — [`catalog/page.tsx:311-314`](app/(app)/catalog/page.tsx#L311-L314): การ์ดคอร์สที่ยังปลดล็อกไม่ได้ มี icon 🔒 (Lock) + การ์ดจางลง (`opacity-60`) + ข้อความ "ต้องผ่าน {prerequisiteCourseCode} ก่อน" ครบ |
| "Role-Based Navigation ไม่ชัดเจน ไม่มี label" | **มีแล้ว** — [`AppShell.tsx:179-182`](components/AppShell.tsx#L179-L182): กล่อง "กำลังดูมุมมอง" + label มี emoji ต่อ role (👤/🧑‍💼/📊/🛠️) ใต้ sidebar ตลอดเวลา และมี role-switch tabs ให้ admin สลับดูได้จริงด้วย |
| "Mobile Layout ไม่ชัดเจน เป็น Fixed layout" | **ไม่จริง** — [`AppShell.tsx:151-189`](components/AppShell.tsx#L151-L189): มี hamburger menu, mobile drawer (`translate-x-full`/`translate-x-0`), backdrop overlay, ปิดอัตโนมัติเมื่อเปลี่ยนหน้า ครบแล้ว |
| "Large Tables ไม่มี Pagination" (เหมารวมทุกตาราง) | **บางส่วนจริง บางส่วนเท็จ** — Catalog มี pagination ที่ทำไว้ดีแล้ว (ดูหมวด 1.1) มีแค่ตารางใน Dashboard ที่ยังไม่มีจริง ไม่ใช่ "ทุกตาราง" |
| "Error Messages ไม่มี" | **ไม่จริง** — ทุกหน้ามี inline error message ที่ทำงานจริง (ดูหมวด 3.2) ปัญหาจริงคือ pattern ซ้ำ ไม่ใช่ไม่มี |
