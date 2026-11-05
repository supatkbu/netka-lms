// The pass mark shown for a course must be the one grading applies. That is the
// published exam's passScore; CourseMeta.passScore is only a course-level
// default and had drifted (70 on the course vs 80 on the exam for 13 courses).
export function effectivePassScore(
  metaPassScore: number | undefined | null,
  quizzes: { passScore: number; status?: string }[]
): number {
  const published = quizzes.find((q) => q.status === "published");
  return published?.passScore ?? metaPassScore ?? 70;
}
