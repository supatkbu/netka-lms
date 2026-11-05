# NLG all-courses platform operational audit — 2026-11-04

Scope: read-only Production audit. No publish, assignment, enrollment, learner progress, quiz attempt, source upload, or data mutation.

## Executive result

- **Platform services are running, but readiness is not healthy:** frontend, backend, Keycloak, MinIO, reporting DB, Moodle and Moodle DB are each 1/1 in Swarm. Frontend unauthenticated `/course/127` correctly redirects to login.
- **Backend readiness currently returns HTTP 503.** MinIO is 200 and Keycloak JWKS is 200 with two signing keys. Moodle service root returns 303 to `localhost:8080`; the readiness fetch follows that redirect inside the backend container and receives `ECONNREFUSED`. Moodle webservice traffic itself is returning HTTP 200, so this is a readiness probe/configuration defect rather than proof that Moodle course APIs are down.
- **None of the expected 20 NLG-family courses is learner-ready.** Production contains 18; all 18 are draft/pending with zero ready files, zero published files and zero passed reviews. NLG-VP217 and NLG241 are absent.
- **Storage exists but is not fully verified:** all 112 referenced objects exist; 104 sizes match and 8 differ. All 112 content rows are `need_review`.

## Expected-course crosswalk

| Code | Course ID | Admin route | Learner availability | Release state |
|---|---:|---|---|---|
| NLG101 | 127 | `/course/127` | Hidden/blocked while draft | draft, pending |
| ES101 | 128 | `/course/128` | Hidden/blocked while draft | draft, pending |
| NLG201 | 129 | `/course/129` | Hidden/blocked while draft | draft, pending |
| NLG211 | 130 | `/course/130` | Hidden/blocked while draft | draft, pending |
| NLG212 | 131 | `/course/131` | Hidden/blocked while draft | draft, pending |
| NLG221 | 132 | `/course/132` | Hidden/blocked while draft | draft, pending |
| NLG222 | 133 | `/course/133` | Hidden/blocked while draft | draft, pending |
| NLG301 | 134 | `/course/134` | Hidden/blocked while draft | draft, pending |
| NLG302 | 135 | `/course/135` | Hidden/blocked while draft | draft, pending |
| NLG303 | 136 | `/course/136` | Hidden/blocked while draft | draft, pending |
| NLG231 | 137 | `/course/137` | Hidden/blocked while draft | draft, pending |
| NLGD-MDES | 139 | `/course/139` | Hidden/blocked while draft | draft, pending |
| NLGD-NTA | 140 | `/course/140` | Hidden/blocked while draft | draft, pending |
| NLGD-NTS | 141 | `/course/141` | Hidden/blocked while draft | draft, pending |
| NLGD-SAAS | 142 | `/course/142` | Hidden/blocked while draft | draft, pending |
| NLG401 | 143 | `/course/143` | Hidden/blocked while draft | draft, pending |
| NLG402 | 144 | `/course/144` | Hidden/blocked while draft | draft, pending |
| NLG403 | 145 | `/course/145` | Hidden/blocked while draft | draft, pending |
| NLG-VP217 | missing | none | unavailable | missing |
| NLG241 | missing | none | unavailable | missing |

Numeric course ID 138 was not inferred to represent either missing code; no authoritative crosswalk supports that claim.

## Access and route behavior

- `/course/:id` is the course-detail/admin-review surface. The current frontend image is `netka-lms-frontend:nlg-adminpreview4-20261104` and supports separate admin preview actions for every server-authorized video/document file in a lesson.
- Admin preview does not create learner progress. Backend content authorization remains authoritative: draft/non-free/facilitator-only files are accessible to admin; facilitator-only files are not disclosed to enrolled non-admin learners.
- `/learning/:id` remains a learner surface and is subject to enrollment, publication and sequential-completion gates. A `visibility=public` value does not override `status=draft` or unpublished content.
- Publish readiness and publication routes are admin-only. Course detail logic permits admins to inspect a draft but returns not-found/hidden behavior to ordinary learners.
- Actual interactive clicks were not performed during this all-course audit because the shared Chrome window was under user control. The audit therefore does not claim browser playback for all 18 courses.

## Evidence and tests

- Production Swarm: core services listed above are 1/1.
- Live frontend unauthenticated request: `/course/127` → 307 login redirect → login page 200.
- Live backend readiness: 503 `unavailable`; dependency isolation identifies Moodle-root redirect as the failing probe.
- Content authorization controller suite: 9/9 passed, including admin draft/non-video/facilitator-only access and learner denial cases.
- Course service suite passed, including draft hidden from learner and visible to admin.
- Two course-controller tests fail because their mocks expect `service.list(userId)` while the current controller calls `service.list(userId, false)`. This is development-test drift, not live evidence that the route is broken, but it keeps the repository test gate red.
- Inventory source: `nlg-production-audit-2026-11-04.md/.csv/.json` from the independent DB/MinIO audit: 18 courses, 93 lessons, 112 files, objects present 112/112, sizes matching 104/112.

## Operational vs release-readiness conclusion

The platform can serve authenticated admin inspection routes and storage objects exist, but the system should **not** be described as fully healthy or the NLG catalog as ready for real learners. Required blockers are:

1. Correct the Moodle readiness target/redirect behavior so `/health` returns a truthful 200.
2. Reconcile the eight storage-size mismatches.
3. Add the two missing courses NLG-VP217 and NLG241.
4. Move all required files from `need_review` to a reviewed/ready state, complete independent content reviews, and publish only after each course passes its release gate.
5. Repair the two stale controller tests before treating the automated gate as green.

