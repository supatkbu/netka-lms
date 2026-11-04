# Admin Course Approval Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Admin ที่ได้รับมอบหมายอนุมัติวิชาที่ตนเป็นผู้สร้าง/ผู้ส่งตรวจได้ โดยเกณฑ์เผยแพร่อื่นและประวัติยังคงเดิม

**Architecture:** คง Roles(admin) และ assigned-reviewer authorization ใน controller/service เปลี่ยนเฉพาะเงื่อนไขห้าม owner/submitter เป็น reviewer และเงื่อนไขเดียวกันใน readiness ปรับ UI ให้แจ้ง self-review อย่างชัดเจน ใช้ข้อมูล audit เดิม ไม่มี migration

**Tech Stack:** NestJS, TypeORM, Jest, Next.js/React, Vitest

**Spec:** docs/superpowers/specs/2026-11-04-admin-course-approval-design.md

## Global Constraints

- ทำใน workspace เท่านั้น ยังไม่ deploy/commit/push/อนุมัติหรือเผยแพร่วิชาจริง
- คง role admin, actor จาก req.user.sub และการบังคับ reviewer ที่ได้รับมอบหมาย
- คง mandatory checklist, immutable completed review, source/files/assessment/skill/release gates
- ไม่เปลี่ยนประวัติเก่า ไม่ปลอมตัวตน และไม่แก้ข้อมูลผู้เรียน
- รักษา dirty worktree และการแก้ไขอื่นของผู้ใช้
- ก่อน deploy ต้อง commit source ก่อน build และมี backup/restore/rollback ตามกฎโครงการ

## Review Focus

- ผู้ไม่มี role admin ต้องถูกปฏิเสธแม้เป็น owner
- Admin ที่ไม่ได้รับมอบหมายต้องกด checklist/result ไม่ได้
- Admin self-review ต้องไม่ผ่านเมื่อ checklist ไม่ครบ
- Review เก่าที่ passed แล้วต้องแก้ซ้ำไม่ได้
- Review ผ่านต้องไม่ทำให้ source/skill/assessment/files/release ที่ยังขาดกลายเป็นผ่าน

### Task 1: Review authorization และ audit

**Files:** backend/src/content-review/content-review.service.ts, content-review.entity.ts, content-review.service.spec.ts, content-review.controller.ts และ controller test ที่เกี่ยวข้อง

**Interfaces:** คง signatures submitForReview/updateChecklist/submitResult; controller มี Roles(admin) และใช้ req.user.sub ตามเดิม

- [ ] เขียน test ให้ submitter/owner ที่เป็น assigned reviewer ส่งตรวจและอนุมัติได้เมื่อ checklist ครบ พร้อม audit actor/time จริง
- [ ] รัน Jest เฉพาะชุดและเห็น fail จากข้อห้าม self-review เดิม
- [ ] ลบเฉพาะ self-review rejection ที่ submitForReview/assertAssignedReviewer คง assignment/identity/status/checklist checks ปรับ comment entity ที่คลาดเคลื่อน
- [ ] ทดสอบ non-admin controller, unassigned admin, missing actor, incomplete checklist และ completed immutable
- [ ] รันชุดทดสอบใหม่ให้ผ่าน

### Task 2: Publish readiness

**Files:** backend/src/courses/courses.module.ts และ courses service specs

**Interfaces:** checkPublishReadiness(courseId) ยังคืนรูปแบบเดิม ผล reviewed ต้องผ่านเมื่อ assigned reviewer เป็น actor จริงและ checklist ครบ แม้ตรง owner/submitter

- [ ] เพิ่ม failing test สำหรับ completed assigned-admin self-review และกรณีขาด gate อื่น
- [ ] รัน test ให้เห็น fail ด้วยกฎ independent reviewer เดิม
- [ ] เปลี่ยนเฉพาะ validReview และ label ให้สอดคล้อง คง reviewedBy===reviewerId/status/checklist ทุกตัว
- [ ] รัน regression ว่าขาด sources/files/assessment/skill/release ยัง ready=false และ actor mismatch ยังไม่ผ่าน

### Task 3: หน้าจอและการตรวจรวม

**Files:** frontend/components/admin/ContentReviewStep.tsx, test ของ component และข้อความผู้ตรวจใน frontend ที่เกี่ยวข้อง

**Interfaces:** ใช้ API เดิม ไม่เพิ่ม endpoint auto-approve

- [ ] เพิ่ม failing UI test ให้เลือกตนเองได้และเห็นคำเตือนตรวจงานตนเองเมื่อ reviewer ตรง owner/submitter
- [ ] ตรวจ component ปัจจุบันก่อนแก้ ไม่ทับงานอื่น ปรับข้อความและตัวกรองเฉพาะที่จำเป็น
- [ ] รันทดสอบ component/TypeScript และ backend/frontend suite ของโครงการ รายงาน failures ที่มีอยู่เดิมทุกจุด ไม่อ้าง green หากยังมี fail
- [ ] อัปเดตเอกสารนโยบายให้ระบุข้อยกเว้น admin self-review ตามคำสั่งผู้ใช้ ก่อนส่งขึ้นระบบจริง
- [ ] ขอ independent code review; แก้ข้อพบ; ส่งผล diff/tests และขอคำสั่ง deploy แยก โดยไม่อนุมัติวิชาอัตโนมัติ

## Pending execution approval

ผู้ใช้ยืนยันแบบและขอบเขตทุกวิชาแล้ววันที่ 4 พฤศจิกายน 2569 เริ่ม implementation ใน workspace โดย lms-page-editor และตรวจโค้ดอิสระก่อนส่งมอบ ยังไม่ deploy/commit/push หรือเปลี่ยนผลอนุมัติ Production และไม่ลดเกณฑ์เผยแพร่อื่นของ NLG-VP217
