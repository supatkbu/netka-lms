# 🔧 Netka Academy — รายการปรับปรุง UX (ตรวจจากโค้ดจริง)

**วันที่ตรวจสอบ:** 22 ก.ค. 2569
**ขอบเขต:** `frontend/` (Next.js App Router) — ทุก path/component ด้านล่างอ้างอิงไฟล์ที่มีอยู่จริงในโปรเจกต์นี้เท่านั้น

> เอกสารฉบับก่อนหน้าที่มีคนส่งมา (อ้าง `src/pages/Catalog.tsx`, `src/components/FilterBar.tsx` ฯลฯ) **ใช้ path แบบ Create-React-App ซึ่งไม่มีอยู่ในโปรเจกต์นี้เลย** (โปรเจกต์นี้เป็น Next.js App Router: หน้าอยู่ที่ `app/(app)/*`) และหลายข้อที่อ้างว่า "ยังไม่มี" จริงๆ **มีอยู่แล้วในโค้ด** — ดูหัวข้อ "ข้อที่เอกสารเดิมกล่าวผิด" ท้ายไฟล์

---

## 🎯 หมวด 1: Data Presentation

### 1.1 ตารางใน Dashboard/Executive ไม่มี Pagination (แต่ Catalog มีแล้ว)
**ความรุนแรง:** 🟡 กลาง
**ยืนยันจากโค้ด (อัปเดต 4 ส.ค. 2569 — เดิม dashboard/page.tsx โดนแก้/รวมกับหน้า /path เดิม ทำให้เลขบรรทัดเก่าเพี้ยน แต่ปัญหายังจริงอยู่ที่ตำแหน่งใหม่):** `grep PAGE_SIZE` เจอเฉพาะใน [`app/(app)/catalog/page.tsx:52`](app/(app)/catalog/page.tsx#L52) (มี page state, slice, ปุ่มก่อนหน้า/ถัดไป ครบแล้ว) — แต่ "รายวิชาที่ลงทะเบียนเรียนทั้งหมด" ([`app/(app)/dashboard/page.tsx:616-659`](app/(app)/dashboard/page.tsx#L616-L659)) และ "รายวิชาที่ได้รับมอบหมาย" (`:661-732`) ยัง render ทั้ง array ด้วย `.map()` ตรงๆ ไม่มี slice/pagination เลย
**ผลกระทบ:** ถ้าจำนวนแถวโตขึ้น (เช่น รายวิชาในเส้นทางการเรียนรู้เยอะขึ้น) หน้าจะยาวและช้าลงเรื่อยๆ
**วิธีแก้:** ใช้ pattern เดียวกับ Catalog (page state + `slice((page-1)*SIZE, page*SIZE)`) — ไม่ต้องสร้าง component ใหม่ ก็อป pattern ที่มีอยู่แล้วในไฟล์เดียวกันของโปรเจกต์ไปใช้กับตารางอื่น

### 1.2 Executive Dashboard — 4 Filter ไม่มีปุ่ม "ล้างตัวกรอง"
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
**ความรุนแรง:** 🟢 ต่ำ
**ยืนยันจากโค้ด:** [`app/(app)/dashboard/page.tsx:391-403`](app/(app)/dashboard/page.tsx#L391-L403) — ปุ่ม 2 แท็บ "ภาพรวมของฉัน" / "เส้นทาง & ทักษะ" เป็นข้อความล้วน ไม่มี icon หรือ description ใต้ label (ต่างจาก Nav sidebar ใน `AppShell.tsx` ที่มี icon ทุกอันแล้ว)
**วิธีแก้:** เพิ่ม icon จาก `lucide-react` (ที่ใช้อยู่แล้วทั้งโปรเจกต์) หน้าแต่ละ label เช่น `<LayoutGrid size={14}/> ภาพรวมของฉัน`

### 2.2 Admin Sidebar — 9 เมนูไม่มีการจัดกลุ่ม
**ความรุนแรง:** 🟡 กลาง
**ยืนยันจากโค้ด:** [`components/AppShell.tsx:55-65`](components/AppShell.tsx#L55-L65) `NAV_BY_ROLE.admin` เป็น array แบน 9 รายการต่อกัน (สร้างรายวิชาใหม่, รายวิชาทั้งหมด, รีเซ็ต, ผู้ใช้, สิทธิ์, กระดาน 3 รายการ, ...) ไม่มี grouping/section header
**วิธีแก้:** เปลี่ยน `NAV_BY_ROLE.admin` จาก flat array เป็น array ของกลุ่ม (`{group: "จัดการรายวิชา", items: [...]}, {group: "ผู้ใช้และสิทธิ์", items:[...]}, {group: "กระดานสนทนา", items:[...]}`) แล้วให้ sidebar render เป็น section พร้อม header เล็กๆ คั่นแต่ละกลุ่ม — จุดแก้อยู่ที่ไฟล์เดียว (`AppShell.tsx`) ไม่ต้องแตะไฟล์อื่น

### 2.3 Certificate Empty State ไม่มีปุ่ม CTA
**ความรุนแรง:** 🟢 ต่ำ
**ยืนยันจากโค้ด:** [`app/(app)/certificates/page.tsx:67-70`](app/(app)/certificates/page.tsx#L67-L70) มีข้อความอธิบายแล้ว ("ยังไม่มีใบประกาศนียบัตร — ผ่านแบบทดสอบ...") แต่ไม่มีปุ่ม/ลิงก์ไปหน้า `/catalog`
**วิธีแก้:** เพิ่ม `<Link href="/catalog">เลือกรายวิชาที่จะเรียน →</Link>` ต่อท้ายข้อความเดิม

---

## 🎯 หมวด 3: Error Handling & Loading State

### 3.1 ไม่มี Loading Skeleton — ทุกหน้าใช้ข้อความล้วน
**ความรุนแรง:** 🟢 ต่ำ
**ยืนยันจากโค้ด:** grep หา `Skeleton` ทั่ว `app/` และ `components/` **ไม่พบเลยสักไฟล์** — ทุกหน้าที่ตรวจ (catalog, admin, executive) ใช้ `<div>กำลังโหลด...</div>` ธรรมดา
**วิธีแก้:** ไม่จำเป็นเร่งด่วน (ข้อความ loading ที่มีอยู่ชัดเจนพอใช้งานได้จริง) — ถ้าจะทำ ควรทำเป็น 1 shared component (`components/ui/Skeleton.tsx`) ใช้ร่วมกันทุกหน้า แทนที่จะเขียนซ้ำ

### 3.2 Error Handling เป็น pattern ซ้ำต่อหน้า ไม่มีจุดกลาง (ไม่ใช่ "ไม่มี error handling" ตามที่เอกสารเดิมอ้าง)
**ความรุนแรง:** 🟡 กลาง
**ยืนยันจากโค้ด:** ทุกหน้าที่ตรวจ (`admin/page.tsx:73`, `executive/page.tsx`, `manager/page.tsx` ฯลฯ) มี `loadError` state + render ข้อความแดงอยู่แล้วจริง (`โหลดข้อมูลไม่สำเร็จ: {loadError}`) — **ใช้งานได้จริง ไม่ใช่ error หายเงียบ** แต่ทุกหน้าเขียน pattern นี้ซ้ำเอง ไม่มี hook/component กลาง และ**ไม่มี error logging service (Sentry หรืออื่นๆ)** เลยทั้งโปรเจกต์
**วิธีแก้:** สร้าง `useAsyncData` hook กลาง (loading/error/data 3 state) ให้ทุกหน้าเรียกใช้แทนเขียน `useState` 3 ตัว + `useEffect` ซ้ำเอง — ลด boilerplate ได้จริงเพราะ pattern เหมือนกันทุกหน้าที่ตรวจ ส่วนเรื่อง error logging service เป็นการตัดสินใจระดับ infra ต้องคุยกับทีมก่อนว่าจะใช้ของจริงหรือไม่

---

## 🎯 หมวด 4: Accessibility

### 4.1 aria-label ใช้ไม่ทั่วถึง (ไม่ใช่ "ไม่มีเลย")
**ความรุนแรง:** 🟡 กลาง
**ยืนยันจากโค้ด:** `grep -rl aria-label app components` เจอใน **12 จาก 74 ไฟล์ .tsx** — `AppShell.tsx` ทำไว้ดีแล้ว (ปุ่มเปิด/ปิดเมนู, ออกจากระบบ มี aria-label ครบ) แต่ icon-only button ในหน้าอื่นจำนวนมากไม่มี
**วิธีแก้:** ไล่ตรวจทุก `<button>` ที่มีแค่ icon ไม่มีข้อความ (ใช้ ESLint rule `jsx-a11y/aria-label` บังคับตรวจตอน build จะช่วยจับได้อัตโนมัติแทนไล่มือ)

---

## 🎯 หมวด 5: พบระหว่าง Proactive Sweep (4 ส.ค. 2569)

### 5.1 Backend มี route ให้ org-units/library management แต่ frontend ยังไม่มีหน้าเรียกใช้เลย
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

## ❌ ข้อที่เอกสารฉบับก่อนหน้ากล่าว "ผิด" (ของจริงมีอยู่แล้ว — อย่าทำซ้ำ)

| ข้อที่อ้างว่าเป็นปัญหา | สถานะจริงในโค้ด |
|---|---|
| "Course Prerequisites ไม่เห็นชัด ไม่มี visual indicator" | **มีแล้ว** — [`catalog/page.tsx:311-314`](app/(app)/catalog/page.tsx#L311-L314): การ์ดคอร์สที่ยังปลดล็อกไม่ได้ มี icon 🔒 (Lock) + การ์ดจางลง (`opacity-60`) + ข้อความ "ต้องผ่าน {prerequisiteCourseCode} ก่อน" ครบ |
| "Role-Based Navigation ไม่ชัดเจน ไม่มี label" | **มีแล้ว** — [`AppShell.tsx:179-182`](components/AppShell.tsx#L179-L182): กล่อง "กำลังดูมุมมอง" + label มี emoji ต่อ role (👤/🧑‍💼/📊/🛠️) ใต้ sidebar ตลอดเวลา และมี role-switch tabs ให้ admin สลับดูได้จริงด้วย |
| "Mobile Layout ไม่ชัดเจน เป็น Fixed layout" | **ไม่จริง** — [`AppShell.tsx:151-189`](components/AppShell.tsx#L151-L189): มี hamburger menu, mobile drawer (`translate-x-full`/`translate-x-0`), backdrop overlay, ปิดอัตโนมัติเมื่อเปลี่ยนหน้า ครบแล้ว |
| "Large Tables ไม่มี Pagination" (เหมารวมทุกตาราง) | **บางส่วนจริง บางส่วนเท็จ** — Catalog มี pagination ที่ทำไว้ดีแล้ว (ดูหมวด 1.1) มีแค่ตารางใน Dashboard ที่ยังไม่มีจริง ไม่ใช่ "ทุกตาราง" |
| "Error Messages ไม่มี" | **ไม่จริง** — ทุกหน้ามี inline error message ที่ทำงานจริง (ดูหมวด 3.2) ปัญหาจริงคือ pattern ซ้ำ ไม่ใช่ไม่มี |
