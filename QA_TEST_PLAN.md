# Netka Academy LMS — QA Test Plan (Dev/Staging)

- **Target environment:** nks-lms-staging (10.1.1.184) — isolated from production Swarm
- **Prepared:** 2026-08-28
- **Scope:** Functional QA across authentication, course/content, assessment, enrollment, admin, reporting, storage/compliance, and non-functional checks.
- **Note:** Current staging frontend/backend image tag is `user-delete-20260828-045309-user-delete` — a user-delete feature/fix deployed same day this plan was written. Prioritize ADM-04 and AUTH-01/03 first.

## 1. Authentication / SSO (Keycloak)

| ID | Test case | Preconditions | Steps | Expected result |
|---|---|---|---|---|
| AUTH-01 | Login success, each role | Test accounts exist for student/employee/manager/executive/admin | Log in as each role | Redirects through Keycloak, returns to frontend with valid session and correct role |
| AUTH-02 | Login with wrong password | Valid username, wrong password | Attempt login | Generic error shown; does not reveal whether the account exists |
| AUTH-03 | Session expiry | Logged in, session near expiry | Wait for expiry, then act | Redirects to login cleanly, no crash |
| AUTH-04 | Logout | Logged in | Log out | Session/Keycloak token cleared; protected pages unreachable afterward |
| AUTH-05 | Role-based route access | Logged in as low-privilege role | Navigate directly to a higher-privilege route/URL | Blocked server-side (403), not just hidden in the UI |

## 2. Course & Content (Moodle + frontend)

| ID | Test case | Steps | Expected result |
|---|---|---|---|
| CRS-01 | Course list by role/department | View course catalog as different roles | Only entitled courses shown |
| CRS-02 | Course detail page | Open a course | Description, chapter count, duration, "ในคอร์สนี้ประกอบด้วย", learning outcomes all populated |
| CRS-03 | Lesson content load | Open a lesson | Content loads fully; attached files (MinIO) open correctly |
| CRS-04 | Progress tracking | Study partway, leave, return | Progress saved and resumes at the correct point |

## 3. Quiz / Assessment

| ID | Test case | Steps | Expected result |
|---|---|---|---|
| QUIZ-01 | Chapter quiz submission | Answer and submit a quiz | Score calculated correctly, recorded in `lms_reporting` |
| QUIZ-02 | End-of-category exam (20 questions) | Complete the exam | Pass/fail determined correctly against threshold |
| QUIZ-03 | Quiz retry | Retry a quiz where allowed | Attempt count / latest score follows policy |
| QUIZ-04 | Network interruption during submission | Drop connection mid-submit | No silent loss of already-answered items; clear error surfaced |

## 4. Enrollment & Mandatory Learning

| ID | Test case | Steps | Expected result |
|---|---|---|---|
| ENR-01 | Self-enrollment | Enroll in an open course | Immediate access granted |
| ENR-02 | Mandatory learning assignment | Check org_unit/department rule | Course auto-assigned per rule |
| ENR-03 | Deadline notification | Approach/miss a mandatory deadline | LINE notification fires as configured |

## 5. Admin / Content Management

| ID | Test case | Steps | Expected result |
|---|---|---|---|
| ADM-01 | Create/edit Program → Course → Chapter → Lesson | Build structure via admin | Saved correctly, order preserved |
| ADM-02 | Publish a draft course | Publish | Appears in catalog immediately as intended |
| ADM-03 | Delete/close a course | Remove or close a course with active enrollments | Effect on enrolled learners matches intended behavior — no unintended data loss |
| ADM-04 | **User delete (priority — today's deploy)** | Delete a user via admin/Keycloak | Correct cascade: sessions revoked, org/role data consistent, no orphaned enrollment/reporting records, no ability to re-login with old session |

## 6. Reporting / Analytics

| ID | Test case | Steps | Expected result |
|---|---|---|---|
| RPT-01 | Individual/department progress report | Pull a report | Numbers match `lms_reporting` DB directly, not mocked |
| RPT-02 | Weekly KPI summary | Generate summary | Completion/enrollment figures correct |

## 7. Storage & Compliance

| ID | Test case | Steps | Expected result |
|---|---|---|---|
| STG-01 | File upload via MinIO | Upload a course asset | Stored and retrievable |
| PDPA-01 | Data retention job (`pdpa-retention`) | Review retention behavior | Data retained/purged per actual policy, not early or late |

## 8. Non-functional

| ID | Test case | Steps | Expected result |
|---|---|---|---|
| NF-01 | Service health | Check all deployed containers | All report `healthy` |
| NF-02 | Concurrent login load | Simulate multiple simultaneous sessions | No crash; acceptable response time |
| NF-03 | Observability | Trigger a simulated error | Error rate visible on the `Netka Staging Overview` Grafana dashboard |

## Sign-off

| Role | Name | Date | Result |
|---|---|---|---|
| Tester | | | |
| Reviewer | | | |
