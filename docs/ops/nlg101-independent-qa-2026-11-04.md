# NLG101 independent QA — 2026-11-04

Scope: Production course 127 (`NLG101`, `v2-draft`). Review only; no publish, learner completion, score, or progress mutation.

## Result

| Area | Result | Evidence |
|---|---|---|
| Course structure | PASS | 1 chapter, 7 lessons, 13 content files; staged lessons contain objectives, content, summary, and sources; no TODO/TBD/FIXME. |
| Quiz structure | PASS | 10 questions; 4 unique options each; valid correct index; explanation and lesson mapping present. |
| Quiz factual review | PASS after remediation | Q01–Q07 and Q09–Q10 corroborated with authored lessons/source snippets. Q08 was ambiguous between service port 3000 and compose host mapping 443→3000; wording was remediated in staged and Production quiz JSON, choices/correctIndex unchanged, review remains pending. Revised wording explicitly asks for the Installation Guide service port and excludes host-port mapping. |
| Video asset integrity | PASS (binary) | Five Production MP4 sizes/ETags match the staged v2 assets: 5,651,258; 6,016,831; 5,255,209; 5,308,717; 4,985,436 bytes. |
| Admin preview workflow | CODE/DEPLOY PASS; visual playback BLOCKED | Frontend now exposes non-free course content to an admin reviewer without learner progress and prefers the lesson video. Targeted Vitest 4/4 and fresh TypeScript check passed. Production image `netka-lms-frontend:nlg-adminpreview3-20261104` converged 1/1. Actual post-deploy clicks could not be completed because Computer Use repeatedly failed to activate the captured Chrome window. |
| Date-picker regression | PASS (build source) | Preview image was rebuilt from `/home/netka/build/datepicker-20261104-frontend`; pre-build grep confirmed `ThaiDateInput` retains `showPicker`. Rollback images remain available. |
| Skill mapping | PASS | NLG skill 100%, active taxonomy skill `b260f9d0-f2f7-423d-a9bc-24070c1b2659` under Product Knowledge; total = 100. |
| Source metadata | PARTIAL / FAIL gate | Five catalog links are metadata-valid (MAN260, SLIDE, MET, NTS, Data Dictionary), but authored references IG280, SO217, RES-A and RES-B are not linked. Remote accessibility of the new MAN260 asset is not proven; upload was policy-blocked pending exact authorization. |
| Diagrams/documents | BLOCKED | Eight Production documents are counted by the UI and staged lesson structure is present, but an actual Production visual review of all diagrams was not completed because the shared Chrome window could not be activated. |

## Code and verification

- `frontend/components/CourseDetailDemo.tsx`: role-gated admin preview, learner free-preview behavior preserved, video preferred for admin review.
- `frontend/app/(app)/course/[id]/page.tsx`: uses the authoritative `isAdmin` value from `useEffectiveUserId`; preview is disabled while impersonating.
- `frontend/components/CourseDetailDemo.test.ts`: four focused tests; all passed.
- `npx tsc --noEmit`: exit 0.
- Production image manifest: `sha256:158d60ecd134c347bb54732851c37f978c75ed19b16d62582ac498e0e8ef9332`.
- Service update: `netka_frontend` converged 1/1; prior `nlg-adminpreview2-20261104` and `datepicker-20261104` images preserved as rollback targets.

## Backup / review state

- Q08 durable pre-snapshot: `/home/netka/backups/nlg101-course127-20261104/q08-before.jsonl`, SHA-256 `e6f1c24258b64445ebf8bc8d3206a567d90a3c9f95b64409553a6c0b408033e1`.
- Course remains draft/pending; `reviewedBy` is blank. No approval or publish row was written by this reviewer.

## Remaining gate blockers

1. Actual admin playback of all five videos and visual inspection of all eight documents/diagrams in Production.
2. Upload/accessibility confirmation for source assets with explicit authorization.
3. Link or formally account for IG280, SO217, RES-A and RES-B.

## Continued media and preview QA

- Full decode-to-EOF using `ffmpeg -v error` passed for all five byte-matched Production v2 MP4 assets, including the first video and optional audio stream. No decode errors were emitted. This proves file integrity, not actual browser playback.
- Production lesson markdown was previously matched by checksum to the local `content_img/NLG101` artifacts. Those artifacts contain exactly eight embedded PNG data URIs (2, 1, 1, 1, 2, 1 across lessons 101-1 through 101-R). Strict base64/image decode passed 8/8 at: 2168×448, 2168×538, 2112×444, 1114×1756, 1792×1154, 2168×274, 552×1884 and 2168×482. No PNG decode error occurred.
- A remaining admin-preview defect was fixed: the course detail previously exposed only one file per lesson and preferred the video, so an independent reviewer could not open the lesson markdown or facilitator-only document. Admin review now exposes every server-authorized file for each lesson with separate video/document actions. Learner free-preview behavior and backend access control are unchanged.
- Focused tests remained 4/4 passing and TypeScript exit 0. Production image `netka-lms-frontend:nlg-adminpreview4-20261104`, manifest `sha256:7db0febf42ba7a97d61b4dca61b2e4da01bc826accaba21939a33f9803cc3b9f`, built successfully and the service converged 1/1. It was built from the current duration image and preserves the date-picker, duration-label and admin-video fixes.
- Actual browser playback/document inspection remains unverified by this reviewer. Chrome is currently on `/learning/127` with audio playing under active user control; Computer Use was stopped to avoid interfering with the user's test.

## Independent reviewer eligibility

- Production course 127 is `draft`, review status `pending`, owner `admin`, and has no `reviewedBy` value.
- There are zero `content_reviews` rows for course 127. Backend policy requires the assigned reviewer actor to be different from both submitter and course owner and requires a complete checklist.
- Therefore the current `admin Test` owner cannot be used as an independent approving reviewer. No review/approval/publish mutation was made; this report is evidence, not a forged release approval.

## Duration audit and remediation

- Production rows: 7 lessons at 45, 40, 45, 40, 50, 30 and 60 minutes; exact sum 310 minutes = 5 hours 10 minutes. These match the authored lesson estimates.
- The five byte-matched v2 MP4 files measure 209.983, 213.143, 187.743, 191.023 and 183.663 seconds via `ffprobe`; total 985.555 seconds = 16 minutes 25.6 seconds.
- Conclusion: 5 hours 10 minutes is valid as the total learning estimate (reading, review and the 60-minute workshop included), but it is not video runtime. The misleading label was the defect; Production duration data did not need mutation.
- `CourseDetailDemo` now labels the value `เวลาเรียนโดยประมาณ` and describes it as including lessons and activities.
- Local focused tests: 4/4 passed; TypeScript check exit 0. Production image `netka-lms-frontend:nlg-duration-20261104` (manifest `sha256:f46b91631e9039ecaa39dd9436c103aab879faebf869a3beddab8b580c17818f`) built successfully and service converged 1/1. It preserves the admin-preview and date-picker fixes from the previous image.
- Actual browser inspection remains unavailable because the Windows workstation is locked. No source upload was attempted or authorized by this duration task.

