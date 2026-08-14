// lib/certificateGap.ts
// Shared "why isn't there a certificate yet" derivation — mirrors the exact
// gate order backend/src/practical/practical.module.ts's maybeIssueCertificate()
// and backend/src/quiz/quiz.service.ts's submit() use (see
// hasUnpassedRequiredPractical + the requireManagerApproval check), so the
// course detail page and the certificates page never disagree about the same
// learner+course. Only ever computes from data the CALLER fetched through a
// learner-permitted endpoint — never guesses at a gate it has no data for.
//
// Notably: quiz.requireManagerApproval itself (whether manager approval is
// even configured for this course) lives on the Quiz row behind an
// admin-only endpoint (GET /courses/:id/quiz/admin, @Roles("admin")) — no
// learner-facing endpoint exposes it. So "no ManagerCourseEvaluation row on
// file" can only ever be phrased as a possibility here, never asserted as a
// confirmed blocker (that would be fabricating a reason we can't verify).
import { PracticalAssessment, PracticalAttempt } from "./api";

export interface CertificateGapReasons {
  // Required practical assessments (PracticalAssessment.isRequired) with no
  // PracticalAttempt at status "passed" for this user — a real, verifiable
  // blocker straight from the backend's hasUnpassedRequiredPractical() rule.
  outstandingPracticalTitles: string[];
  // True when this user+course has no ManagerCourseEvaluation row at all.
  // NOT the same as "manager approval is required and pending" — see the
  // module comment above for why this can't be asserted as a fact.
  managerApprovalUnknown: boolean;
}

export function computeCertificateGap(
  requiredAssessments: PracticalAssessment[],
  practicalAttempts: PracticalAttempt[],
  hasManagerEvaluation: boolean
): CertificateGapReasons {
  const outstandingPracticalTitles = requiredAssessments
    .filter((a) => !practicalAttempts.some((t) => t.assessmentId === a.assessmentId && t.status === "passed"))
    .map((a) => a.title);
  return { outstandingPracticalTitles, managerApprovalUnknown: !hasManagerEvaluation };
}
