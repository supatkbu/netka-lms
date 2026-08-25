import { TeamSkillGapSummary } from "@/lib/api";

export interface TeamSkillGapPresentation {
  label: string;
  tone: "teal" | "amber" | "red" | "neutral";
  hasDecisionGradeScore: boolean;
}

const VERIFIED_TONE: Record<NonNullable<TeamSkillGapSummary["bucket"]>, "teal" | "amber" | "red"> = {
  "ต่ำ": "teal",
  "ปานกลาง": "amber",
  "สูง": "red",
};

export function teamSkillGapPresentation(summary?: TeamSkillGapSummary): TeamSkillGapPresentation {
  if (!summary || summary.verificationStatus !== "VERIFIED" || summary.worstGapScore === null || summary.bucket === null) {
    return { label: "ยังไม่มีข้อมูลยืนยัน", tone: "neutral", hasDecisionGradeScore: false };
  }
  return { label: summary.bucket, tone: VERIFIED_TONE[summary.bucket], hasDecisionGradeScore: true };
}
