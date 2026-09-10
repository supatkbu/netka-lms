"use client";

import { ClipboardCheck, FileText, ListChecks, PlayCircle } from "lucide-react";

export type LearningStep = "video" | "content" | "activity" | "quiz";

const STEPS: { id: LearningStep; label: string; icon: typeof PlayCircle }[] = [
  { id: "video", label: "วิดีโอ", icon: PlayCircle },
  { id: "content", label: "เนื้อหา", icon: FileText },
  { id: "activity", label: "กิจกรรม", icon: ListChecks },
  { id: "quiz", label: "แบบทดสอบ", icon: ClipboardCheck },
];

// Video -> Content -> Activity -> Quiz tab bar. The Quiz tab is always
// shown (for a consistent 4-step flow across all 16 lessons, matching the
// reference design's mission-flow layout) but only ever actionable on the
// one real Lesson that's the course's end-of-course exam gateway
// (Lesson.type === "Quiz") — QuizStep itself renders the honest "unlocks
// at the final lesson" message on every other Lesson (see
// missionGrouping.ts's isQuizLesson).
export function LessonStepTabs({ active, onChange }: { active: LearningStep; onChange: (step: LearningStep) => void }) {
  return (
    <div className="flex gap-1 rounded-full bg-gray-100 p-1">
      {STEPS.map((step) => {
        const Icon = step.icon;
        const isActive = step.id === active;
        return (
          <button
            key={step.id}
            type="button"
            onClick={() => onChange(step.id)}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-colors ${
              isActive ? "bg-white text-teal shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            <Icon size={14} />
            {step.label}
          </button>
        );
      })}
    </div>
  );
}
