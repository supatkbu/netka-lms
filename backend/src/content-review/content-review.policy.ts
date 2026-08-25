export const REQUIRED_CONTENT_REVIEW_CHECKS = [
  "title_ok",
  "desc_ok",
  "objectives_ok",
  "audience_ok",
  "lessons_ok",
  "docs_ok",
  "product_info_ok",
  "workflow_ok",
  "terms_ok",
  "no_outdated_info",
  "product_owner_reviewed",
  "video_plays",
  "audio_clear",
  "images_ok",
  "docs_downloadable",
  "links_work",
  "files_intact",
  "quiz_exists",
  "questions_match_content",
  "answers_correct",
  "pass_score_set",
  "retake_configured",
  "scoring_saves_correctly",
  "tech_desktop_ok",
  "tech_mobile_ok",
  "tech_no_console_error",
  "tech_load_speed_ok",
  "tech_browser_compat",
] as const;

const REQUIRED_LEGAL_REVIEW_CHECKS = [
  "legal_no_copyright_issue",
  "legal_sources_cited",
  "legal_no_confidential_data",
] as const;

export function isReviewChecklistComplete(checklist?: Record<string, boolean>): boolean {
  if (!checklist) return false;
  if (!REQUIRED_CONTENT_REVIEW_CHECKS.every((key) => checklist[key] === true)) return false;
  return checklist.legal_not_applicable === true || REQUIRED_LEGAL_REVIEW_CHECKS.every((key) => checklist[key] === true);
}
