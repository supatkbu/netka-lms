import type { Course, Enrollment, RecommendedCourse } from "./api";

export type CatalogQuickFilter = "ทั้งหมด" | "แนะนำสำหรับคุณ" | "ต้องเรียน" | "กำลังเรียน" | "จบแล้ว";
export type CatalogDuration = "ทั้งหมด" | "ต่ำกว่า 2 ชม." | "2-5 ชม." | "มากกว่า 5 ชม.";
export type CatalogSort = "แนะนำ" | "ชื่อ A-Z" | "ระยะเวลา" | "ใหม่ล่าสุด";

export function buildCatalogIndex(
  courses: Course[],
  enrollments: Enrollment[],
  recommendations: RecommendedCourse[]
) {
  const courseIds = new Set(courses.map((course) => course.courseId));
  const activeEnrollments = enrollments.filter(
    (enrollment) => enrollment.status !== "withdrawn" && courseIds.has(enrollment.courseId)
  );
  const enrollmentByCourse = Object.fromEntries(
    activeEnrollments.map((enrollment) => [enrollment.courseId, enrollment])
  ) as Record<string, Enrollment>;
  const passedCourseIds = new Set(
    activeEnrollments.filter((enrollment) => enrollment.status === "passed").map((enrollment) => enrollment.courseId)
  );
  const recommendedCourseIds = new Set(
    recommendations.map((recommendation) => recommendation.courseId).filter((courseId) => courseIds.has(courseId))
  );
  const mandatoryEnrollments = activeEnrollments.filter(
    (enrollment) => enrollment.type === "assigned" && enrollment.status !== "passed"
  );

  return {
    courseIds,
    activeEnrollments,
    enrollmentByCourse,
    passedCourseIds,
    recommendedCourseIds,
    mandatoryEnrollments,
    stats: {
      recommended: recommendedCourseIds.size,
      mandatory: mandatoryEnrollments.length,
      inProgress: activeEnrollments.filter((enrollment) => enrollment.status === "in-progress").length,
      completed: activeEnrollments.filter((enrollment) => enrollment.status === "passed").length,
    },
  };
}

export function filterAndSortCatalog(
  courses: Course[],
  index: ReturnType<typeof buildCatalogIndex>,
  filters: {
    search: string;
    quickFilter: CatalogQuickFilter;
    category: string;
    level: string;
    duration: CatalogDuration;
    sortBy: CatalogSort;
  }
): Course[] {
  const query = filters.search.trim().toLocaleLowerCase("th-TH");
  const matchesQuickFilter = (course: Course) => {
    const enrollment = index.enrollmentByCourse[course.courseId];
    if (filters.quickFilter === "แนะนำสำหรับคุณ") return index.recommendedCourseIds.has(course.courseId);
    if (filters.quickFilter === "ต้องเรียน") return enrollment?.type === "assigned" && enrollment.status !== "passed";
    if (filters.quickFilter === "กำลังเรียน") return enrollment?.status === "in-progress";
    if (filters.quickFilter === "จบแล้ว") return enrollment?.status === "passed";
    return true;
  };
  const matchesDuration = (course: Course) => {
    if (filters.duration === "ต่ำกว่า 2 ชม.") return course.hours < 2;
    if (filters.duration === "2-5 ชม.") return course.hours >= 2 && course.hours <= 5;
    if (filters.duration === "มากกว่า 5 ชม.") return course.hours > 5;
    return true;
  };

  const result = courses
    .filter((course) => filters.category === "ทั้งหมด" || course.tag === filters.category)
    .filter((course) => filters.level === "ทั้งหมด" || course.level === filters.level)
    .filter(matchesDuration)
    .filter(matchesQuickFilter)
    .filter((course) => !query || course.title.toLocaleLowerCase("th-TH").includes(query) || course.code.toLocaleLowerCase("th-TH").includes(query));

  // An exact course-code match must come first ("NDPP100" before "NDPP1000"),
  // then codes that merely start with the query, then title matches; the chosen
  // sort order only breaks ties within each group.
  const searchRank = (course: Course) => {
    if (!query) return 0;
    const code = course.code.toLocaleLowerCase("th-TH");
    if (code === query) return 0;
    if (code.startsWith(query)) return 1;
    return 2;
  };
  return [...result].sort((left, right) => {
    const bySearch = searchRank(left) - searchRank(right);
    if (bySearch !== 0) return bySearch;
    if (filters.sortBy === "ชื่อ A-Z") return left.title.localeCompare(right.title, "th");
    if (filters.sortBy === "ระยะเวลา") return left.hours - right.hours;
    if (filters.sortBy === "ใหม่ล่าสุด") return new Date(right.createdAt ?? 0).getTime() - new Date(left.createdAt ?? 0).getTime();
    const rank = (course: Course) => {
      if (index.recommendedCourseIds.has(course.courseId)) return 0;
      const enrollment = index.enrollmentByCourse[course.courseId];
      if (enrollment?.type === "assigned" && enrollment.status !== "passed") return 1;
      return 2;
    };
    return rank(left) - rank(right);
  
  it("lists an exact code match before longer codes that merely start with it (NDPP100 vs NDPP1000)", () => {
    const list = [course("x1", "NDPP1000"), course("x2", "NDPP100"), course("x3", "NDPP2000", { title: "เกี่ยวกับ NDPP100" })];
    const index = buildCatalogIndex(list, [], []);
    const result = filterAndSortCatalog(list, index, { search: "ndpp100", quickFilter: "ทั้งหมด", category: "ทั้งหมด", level: "ทั้งหมด", duration: "ทั้งหมด", sortBy: "ชื่อ A-Z" } as any);
    expect(result.map((c) => c.code)).toEqual(["NDPP100", "NDPP1000", "NDPP2000"]);
  });
});
}
