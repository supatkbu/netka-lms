"use client";

// Thin route-level fork (see the approved Privacy Foundation redesign plan).
// Every course except PRIVACY_FOUNDATION_COURSE_ID renders LegacyLearningView
// — a byte-for-byte extraction of what used to live directly in this file
// (see frontend/components/learning/LegacyLearningView.tsx, diffable against
// its origin as the rollback anchor). Only courseId "72" (see
// lib/privacyFoundationCourse.ts — corrected from an initially-assumed "52"
// after a real production DB query) gets the new mission/step-based view.
// Nothing else about this route changed.
import { useParams } from "next/navigation";
import LegacyLearningView from "@/components/learning/LegacyLearningView";
import { PrivacyFoundationLearningView } from "@/components/learning/privacy-foundation/PrivacyFoundationLearningView";
import { isPrivacyFoundationCourse } from "@/lib/privacyFoundationCourse";

export default function LearningPage() {
  const params = useParams<{ id: string }>();
  if (isPrivacyFoundationCourse(params.id)) {
    return <PrivacyFoundationLearningView />;
  }
  return <LegacyLearningView />;
}
