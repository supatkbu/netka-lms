# ออกแบบ: อบรม Onsite/Blended — ตารางรอบ, ที่นั่ง, Waitlist

> เอกสารออกแบบ (spec) — ยังไม่ลงมือเขียนโค้ด รอ confirm ก่อนเข้า implementation
> อ้างอิงโค้ดจริง ณ 2026-08-11 (`D:\LMS\lms-project`)

---

## 1. โจทย์

`Workshop` เป็นภาคบังคับของหลักสูตรอย่าง NDPP100 (กิจกรรมเชิงปฏิบัติการที่ต้องทำร่วมกันแบบ
onsite/blended) แต่ระบบไม่มี concept ของ "รอบอบรม" (วันที่/สถานที่/จำนวนที่นั่ง) เลย — ผู้เรียน
ต้องมีที่ให้เลือกรอบ ต้องมี waitlist เมื่อรอบเต็ม และการมาเข้าร่วมจริงต้องผูกกับการผ่านวิชา

---

## 2. สถานะปัจจุบัน (สิ่งที่มีอยู่แล้ว — grounded จากโค้ดจริง)

### 2.1 "Workshop" วันนี้ = แค่ lesson type เดี่ยว ไม่ใช่ event ที่มีเวลา/สถานที่

`Lesson.type` เป็นหนึ่งใน 11 ค่า enum รวม `"Workshop"` (`backend/src/content/lesson.entity.ts:12-24`)
ไม่มี field วันที่/เวลา/สถานที่เลย — มีแค่ `durationMinutes` กับ `completionRule`
(`manual | watch_percent | quiz_score | submit_required`, บรรทัด 32-33) หน้าเรียน
(`frontend/app/(app)/learning/[id]/page.tsx:1147-1149`) ก็ document ไว้ตรงๆว่า "Workshop is a
written exercise" — งานเดี่ยว ทำเอง ไม่ sync กับใคร

### 2.2 ไม่มี concept ตาราง/ที่นั่ง/waitlist ที่ไหนในระบบเลย

grep "session|seat|capacity|waitlist|schedule|room|venue" ทั่ว `backend/src` เจอแต่ false positive
(comment เก่าเรื่อง video-watch "session", และ comment ที่บอกตรงๆว่า **ไม่มี cron/scheduler ในระบบ
เลยสักจุด** — `course-revision.entity.ts:40`, `notification.entity.ts:5`,
`notifications.service.ts:248`) — ไม่มี entity `Room`/`Venue`/`SessionRound`/`Seat`/`Waitlist`
เลยสักตัว

### 2.3 Enrollment ไม่มี delivery-mode/session-date

`Enrollment.dueDate`/`examTargetDate` เป็นวันที่ผู้เรียนตั้งเองเพื่อวางแผน ไม่ใช่ event ที่ตารางจริง
— `CourseMeta` ก็ไม่มี field แยกโหมด self-paced กับ onsite

### 2.4 รูปแบบใกล้เคียงที่สุดที่มีในระบบ (เอาไว้ทำตาม convention)

- `EnrollmentRequest` (`backend/src/team/enrollment-request.entity.ts`) — คิวขอ/อนุมัติ (ไม่ใช่ที่นั่ง/waitlist
  แต่เป็นตัวอย่าง entity แบบ status-enum request ที่มีอยู่แล้ว)
- Module layout ที่ใช้ทั่วทั้งโปรเจกต์: `<name>.entity.ts` + `<name>.service.ts` +
  `<name>.controller.ts` + `<name>.module.ts` + `migrations/*.sql` (ดู `certificates/`)
- Completion-rule gate จริงอยู่ที่ `ContentService.updateLessonProgress()`
  (`backend/src/content/content.service.ts:236-268`) — `switch (lesson.completionRule)` เช็คแต่ละ
  กติกาแล้วคืน `{ completed, blockedReason }` — **จุดนี้คือที่ที่ต้องเพิ่มกติกาใหม่เข้าไป**
- Notification จริงทั้งหมด **คำนวณสดตอน `GET /notifications/:userId` ทุกครั้ง ไม่มี cron** (ผ่าน
  `NotificationsService.computeForUser()`) — เหตุการณ์ที่เกิดขึ้นจริง ณ ตอนนั้น (เช่น ออก
  certificate) เขียนแถวจริงตอนเกิดเหตุ (`notifyCertificateIssued` ฯลฯ) ส่วนอันที่ต้อง "เตือนล่วงหน้า
  N วัน" คำนวณสดจาก field due date ทุกครั้งที่ผู้ใช้เปิดดู — ไม่มี background job ส่งเอง

---

## 3. การตัดสินใจที่ยืนยันแล้ว (2026-08-11)

| ประเด็น | ตัดสินใจ |
|---|---|
| ใครสร้าง/จัดการรอบอบรม | **Admin เท่านั้น** |
| สถานที่จัดเก็บแบบไหน | **ข้อความอิสระต่อรอบ** (ไม่มี Venue entity แยก) |
| ที่นั่งว่างจากคนยกเลิก | **เลื่อนคนในคิว waitlist อัตโนมัติ** + ต้องมีระบบแจ้งเตือน |
| ผูกกับการผ่านวิชาอย่างไร | **บังคับ** — ต้องเข้ารอบจริง (มี attendance check-in) ถึงจะผ่าน lesson/วิชาได้ |

---

## 4. โมเดลข้อมูล (entity ใหม่)

### 4.1 `TrainingSession` — หนึ่งแถวต่อหนึ่ง "รอบอบรม"

```ts
@Entity("training_sessions")
export class TrainingSession {
  @PrimaryGeneratedColumn("uuid") sessionId: string;

  @Column() courseId: string;
  // ผูกกับ Lesson ที่เป็น type "Workshop" โดยตรง — เผื่อคอร์สหนึ่งมีหลาย Workshop
  // lesson คนละหัวข้อ ต้องแยกรอบกันคนละ lesson
  @Column() lessonId: string;

  @Column() title: string;              // เช่น "รอบที่ 1 — 15 ส.ค. 2569"
  @Column({ type: "timestamp" }) startAt: Date;
  @Column({ type: "timestamp", nullable: true }) endAt?: Date;
  @Column({ type: "text" }) location: string;   // ข้อความอิสระ ตามที่ตกลง
  @Column({ type: "int" }) capacity: number;

  @Column({ type: "enum", enum: ["scheduled", "cancelled"], default: "scheduled" })
  status: "scheduled" | "cancelled";

  @Column() createdBy: string;          // admin userId
  @Column({ nullable: true }) createdByDisplayName?: string;
  @CreateDateColumn() createdAt: Date;
}
```

### 4.2 `TrainingSessionBooking` — หนึ่งแถวต่อ (ผู้เรียน × รอบ)

```ts
@Entity("training_session_bookings")
@Index(["sessionId", "userId"], { unique: true })  // จองรอบเดียวกันซ้ำไม่ได้
export class TrainingSessionBooking {
  @PrimaryGeneratedColumn("uuid") bookingId: string;

  @Column() sessionId: string;
  @Column() userId: string;
  @Column({ nullable: true }) userDisplayName?: string;

  @Column({
    type: "enum",
    enum: ["confirmed", "waitlisted", "cancelled", "attended", "no_show"],
  })
  status: "confirmed" | "waitlisted" | "cancelled" | "attended" | "no_show";

  @CreateDateColumn() bookedAt: Date;     // ลำดับคิว waitlist ใช้ค่านี้ (FIFO)
  @Column({ type: "timestamp", nullable: true }) promotedAt?: Date;
  @Column({ type: "timestamp", nullable: true }) decidedAt?: Date; // ตอน mark attended/no_show
}
```

**เหตุผลที่ไม่แยก field `position` สำหรับ waitlist**: `bookedAt` ทำหน้าที่เป็นลำดับ FIFO ได้อยู่แล้ว
(query `ORDER BY bookedAt ASC`) — เพิ่ม field ซ้ำซ้อนโดยไม่จำเป็น

### 4.3 ส่วนที่ต่อยอดของเดิม (ไม่สร้างใหม่)

- `LESSON_TYPES`/`Lesson.type` — ใช้ `"Workshop"` เดิม ไม่เพิ่มค่าใหม่
- `COMPLETION_RULES` (`lesson.entity.ts:32`) — **เพิ่มค่าใหม่ 1 ค่า**: `"session_attendance"` เข้าไป
  ในลิสต์เดิม (`manual | watch_percent | quiz_score | submit_required | session_attendance`)
- `Notification.type` enum (`notification.entity.ts:15-36`) — **เพิ่ม 4 ค่าใหม่**:
  `training_session_booked`, `training_session_waitlisted`, `training_session_promoted`,
  `training_session_cancelled`

---

## 5. Logic หลัก

### 5.1 การจอง (`POST /training-sessions/:id/book`)

```
เริ่ม transaction (กัน race condition ตอนที่นั่งสุดท้ายถูกจองพร้อมกัน):
  ล็อกแถว session (SELECT ... FOR UPDATE)
  นับ confirmed bookings ปัจจุบันของ session นี้
  ถ้า count < capacity  → สร้าง booking status "confirmed" → ยิง notification "booked"
  ถ้า count >= capacity → สร้าง booking status "waitlisted" → ยิง notification "waitlisted"
จบ transaction
```
กันการจองซ้ำ: unique index `(sessionId, userId)` — จองรอบเดียวกันซ้ำไม่ได้ (error ให้ frontend
จับ) แต่จองคนละรอบของ lesson เดียวกันพร้อมกันได้ไหม? **ไม่ควรได้** — ต้องเช็คเพิ่มว่าผู้ใช้คนนี้ไม่มี
booking ที่ยัง active (`confirmed`/`waitlisted`) อยู่ในรอบอื่นของ **lesson เดียวกัน** อยู่แล้ว ก่อนให้จองรอบใหม่

### 5.2 การยกเลิก + เลื่อนคิวอัตโนมัติ (`DELETE /training-sessions/:id/book`)

```
เริ่ม transaction:
  ล็อกแถว session
  set booking.status = "cancelled"
  ถ้า booking เดิม status เป็น "confirmed" (ไม่ใช่ waitlisted ที่ยกเลิกเอง):
    หา waitlisted booking ที่เก่าสุด (ORDER BY bookedAt ASC LIMIT 1) ของ session นี้
    ถ้าเจอ → set status = "confirmed", promotedAt = now() → ยิง notification "promoted"
จบ transaction
```
นี่คือจุดที่ตอบโจทย์ "เลื่อนอัตโนมัติ" ที่ตกลงกันไว้ — เกิดขึ้น ณ ตอนยกเลิกจริง (event-triggered)
ไม่ต้องมี cron เพราะไม่มีอยู่แล้วในระบบนี้ (ตรงกับ pattern การออก certificate ที่ก็ยิง
notification ตอนเกิดเหตุจริงเหมือนกัน)

### 5.3 การเช็คชื่อ/attendance (`PATCH /training-sessions/:id/bookings/:bookingId/attendance`, admin)

Admin เปิดดู roster ของรอบ (เฉพาะ booking ที่ `status = "confirmed"`) หลังวันจริงผ่านไป
(`startAt` ผ่านมาแล้ว — กันการ mark ก่อนงานจะเกิดขึ้นจริง) แล้ว mark ทีละคนเป็น `attended` หรือ
`no_show` — บันทึก `decidedAt`

### 5.4 การผูกกับ Lesson completion (`ContentService.updateLessonProgress`)

เพิ่ม case ใหม่ในสวิตช์เดิมตรงๆ (`content.service.ts:248`):
```ts
case "session_attendance": {
  const attended = await this.trainingSessions.hasAttendedRecord(userId, lessonId);
  satisfied = attended;
  if (!satisfied) blockedReason = "ต้องเข้าร่วมรอบอบรมจริงและถูกเช็คชื่อว่าเข้าร่วมก่อน";
  break;
}
```
`hasAttendedRecord` = มี `TrainingSessionBooking` ที่ `userId` ตรงกัน, `lessonId` (join ผ่าน
`sessionId`) ตรงกัน, และ `status = "attended"` — ไม่ต้องแตะ logic เดิมของ case อื่นเลยแม้แต่บรรทัด
เดียว เพิ่ม case ใหม่เข้าไปเฉยๆ (ของเดิมปลอดภัย 100%)

---

## 6. API (module ใหม่ `backend/src/training-sessions/`)

| Method | Path | Role | หมายเหตุ |
|---|---|---|---|
| POST | `/training-sessions` | admin | สร้างรอบใหม่ |
| PATCH | `/training-sessions/:id` | admin | แก้ไข/ยกเลิกรอบ (status=cancelled) |
| GET | `/training-sessions?lessonId=` | ทุกคนที่ login | รอบที่เปิดอยู่ + จำนวนที่นั่งเหลือ (ไม่โชว์รายชื่อคนอื่น) |
| POST | `/training-sessions/:id/book` | employee | จอง/เข้าคิว |
| DELETE | `/training-sessions/:id/book` | employee (เจ้าของ booking เท่านั้น) | ยกเลิกที่จองไว้ |
| GET | `/training-sessions/:id/bookings` | admin | roster เต็ม (ชื่อ+สถานะ) |
| PATCH | `/training-sessions/:id/bookings/:bookingId/attendance` | admin | mark attended/no_show |

ตาม module convention เดิม: `training-session.entity.ts`,
`training-session-booking.entity.ts`, `training-sessions.service.ts`,
`training-sessions.controller.ts`, `training-sessions.module.ts`,
`migrations/create_training_sessions.sql`

---

## 7. UI

### 7.1 ฝั่ง Admin — หน้าใหม่ `admin/training-sessions/page.tsx`

- เลือกคอร์ส → เลือก Workshop lesson ในคอร์สนั้น → เห็นลิสต์รอบที่มีอยู่ (วันที่/สถานที่/
  confirmed-จาก-capacity/waitlist count)
- ปุ่ม "เปิดรอบใหม่" — ฟอร์ม: วันที่เวลา, สถานที่ (text), ที่นั่ง
- คลิกเข้ารอบใดรอบหนึ่ง → เห็น roster เต็ม (confirmed/waitlisted/cancelled แยกกลุ่ม) — ปุ่ม
  mark attended/no_show ต่อแถว (เปิดใช้งานเฉพาะหลัง `startAt` ผ่านไปแล้ว)
- เพิ่มเมนูซ้าย "จัดการรอบอบรม" (nav entry ใหม่ใน `AppShell.tsx`'s `NAV_BY_ROLE.admin`)

### 7.2 ฝั่งพนักงาน — ใน `learning/[id]/page.tsx` (หน้าเรียน lesson)

เมื่อเจอ lesson ที่ `type === "Workshop"` และ `completionRule === "session_attendance"`:
แทนที่เนื้อหาปกติด้วย "เลือกรอบอบรม" — ลิสต์รอบที่ `status="scheduled"` และ `startAt` ยังไม่ผ่าน
แสดงวันที่/สถานที่/ที่นั่งเหลือ (`capacity - confirmedCount`) หรือ "เต็มแล้ว — เข้าคิว" ถ้าเต็ม —
ปุ่มจอง 1 ปุ่มต่อรอบ ถ้าจองแล้วโชว์สถานะปัจจุบัน (ยืนยันแล้ว/รอคิวลำดับที่ N) พร้อมปุ่มยกเลิก

---

## 8. Edge cases

| กรณี | วิธีจัดการ |
|---|---|
| จองรอบเดียวกันซ้ำ | unique index `(sessionId, userId)` กันไว้ที่ DB level |
| จองสอง-รอบพร้อมกันของ lesson เดียวกัน | เช็ค active booking ของ lesson นี้ก่อนสร้างใหม่ (§5.1) |
| สองคนยกเลิกพร้อมกัน แย่งเลื่อนคิว | ล็อกแถว session ด้วย transaction (§5.2) กันไม่ให้เลื่อนซ้ำ |
| Admin ยกเลิกทั้งรอบ (ไม่ใช่ผู้เรียนยกเลิกเอง) | set ทุก booking ที่ active เป็น "cancelled", ยิง `training_session_cancelled` ให้ทุกคนที่ได้รับผลกระทบ (confirmed+waitlisted) |
| ที่นั่งกรอกเป็น 0 หรือติดลบ | validate ที่ DTO (`@Min(1)`) |
| Workshop lesson ยังไม่มีรอบให้เลือกเลย | โชว์ "ยังไม่มีรอบอบรมเปิด — รอ Admin เปิดรอบ" แทนปุ่มจอง ไม่ error |
| Mark attendance ก่อนวันงานจริง | ปุ่มถูก disable ที่ frontend + reject ที่ backend ถ้า `now() < session.startAt` |

---

## 9. แผน Rollout

**Phase 1 (MVP — ทำรอบนี้)**: entity + API + admin UI (สร้าง/จัดการรอบ, mark attendance) +
employee UI (จอง/ยกเลิก/ดูสถานะคิว) + auto-promote waitlist + notification 4 ประเภทใหม่ + ผูกกับ
completion rule จริง (บังคับตามที่ตกลง) — ครบตามที่คุยกันวันนี้

**Phase 2 (ไม่ทำตอนนี้ — ทำเมื่อมีข้อมูลใช้งานจริงแล้ว)**: เตือนล่วงหน้าก่อนวันอบรม (pattern
เดียวกับ `reminderDaysBefore` ของวิชาบังคับ — คำนวณสดตอน fetch notifications เหมือนกัน), สถิติ
attendance rate บน Executive Dashboard, เทมเพลตรอบอบรมแบบทำซ้ำ (recurring)

---

## 10. คำถามเปิด (ถ้ามี — ตอนนี้ไม่มีจุดที่บล็อกการเริ่ม implement)

ทุกจุดตัดสินใจหลักตกลงกันแล้ว (§3) — จุดเดียวที่อาจต้องคุยเพิ่มถ้าเจอระหว่างทำจริง: ผู้เรียนที่ถูก
mark "no_show" ควรจองรอบใหม่ได้ทันทีไหม หรือต้องมีคนอนุมัติก่อน (เอกสารนี้สมมติว่าจองรอบใหม่ได้
ทันทีเหมือน booking ปกติ — ถือเป็นค่าเริ่มต้นที่สมเหตุสมผล ไม่ใช่การลงโทษ)
