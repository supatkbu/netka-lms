"use client";

import { Lesson } from "@/lib/api";
import { KnowledgeCheckPanel } from "@/components/learning/KnowledgeCheckPanel";

// The learner page no longer surfaces course-level Lab/Assignment records.
// Knowledge checks remain available because they are lesson-scoped and do
// not represent the removed practical-work section.
export function ActivityStep({ lesson }: { lesson: Lesson }) {
  return (
    <div className="flex flex-col gap-3">
      <KnowledgeCheckPanel lessonId={lesson.lessonId} />
    </div>
  );
}
