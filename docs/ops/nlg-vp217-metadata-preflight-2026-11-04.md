# Course146 metadata/reviewer preflight — read-only

No production writes. Prepared manifest: `nlg-vp217-metadata-remediation-manifest-2026-11-04.json`.

## Reviewer eligibility

Actual Keycloak enabled admin-role human candidates: Khatawut (`47817091-c4c9-4dd1-81c4-4452ccb2900b`) and Wiphatta (`5bc742b2-3fb3-4e20-ba29-a9f350118af3`). Role/account existence is not proof either has completed a review or consented to assignment. No assignment, login impersonation, password or role mutation performed.

User selected admin. That account is the semantic creator/owner and is ineligible, even though imported course_meta.ownerUserId stores legacy `admin` and actual Keycloak subject is a UUID. Do not exploit string mismatch to self-approve. Exclude synthetic sso-smoke-test account as a human independent reviewer.

Supported flow: owner authenticates and submits `POST /content-reviews` with selected nonowner reviewerId. Only that reviewer's actual authenticated JWT may update `PATCH /content-reviews/:id/checklist` and `/result`; full checklist required. No agent report substitutes for real identity/review result.

## Source catalog remediation manifest

Six actual local references included with verified existence,size,SHA256,relative source paths: RN217,TR217,FULLTEST217,FLEET217-README,FLEET217-QUICKSTART,IG280. First five hashes matched Supat source manifest exactly; IG280 discovered in the existing source-material tree and hashed independently. No raw binary uploaded.

Live targeted catalog query found none of these target source records; FullTest records found for MDES/NTA are different product/version and cannot substitute. No sourceDocumentId fabricated. Registration/linkage requires honest confidentiality/latest-version decisions and local-versus-remote access disclosure. IG280 is older2.8.0, so do not mark latest by default merely to satisfy publication gate; ReleaseNote confidentiality and unreviewed screenshot content also require source-owner review. Source metadata registration alone does not prove LMS source accessibility or Lab success.

## Skill mapping — allocation decision required

Verified active NLG skill `b260f9d0-f2f7-423d-a9bc-24070c1b2659`, Product Knowledge competency `a1cc9ec7-02ad-4ded-a45c-80ef4c7ab32e`.

`course_skill_weights` represents contributions across ALL courses for one skillName, intended to total100, not a separate100 per course. Existing course127 already contributes NLG100. The service exposes global total and UI shows X/100; no hard DB constraint prevents bad allocations. Therefore copying NLG100 to146 would incorrectly total200. Weight remains UNDECIDED, with no arbitrary small value to clear readiness and no rebalance of127 outside scope. L&D-approved course allocation is required.

Course147,course127 mapping,all learners,source/skill/review statuses and publication unchanged. Existing source/skill/reviewer blockers are not resolved by this preflight.
