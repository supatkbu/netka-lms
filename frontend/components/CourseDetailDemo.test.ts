import { describe, expect, it } from "vitest";
import { selectPreviewFileId } from "./CourseDetailDemo";
import type { ContentFile } from "@/lib/api";

const files = [
  { contentFileId: "private-video", lessonId: "lesson-1", isFreePreview: false, contentType: "Video" },
  { contentFileId: "free-document", lessonId: "lesson-2", isFreePreview: true, contentType: "Document" },
] as ContentFile[];

describe("selectPreviewFileId", () => {
  it("does not expose non-free content in the learner course preview", () => {
    expect(selectPreviewFileId(files, "lesson-1")).toBeUndefined();
  });

  it("lets an admin reviewer preview non-free content without learner progress", () => {
    expect(selectPreviewFileId(files, "lesson-1", true)).toBe("private-video");
  });

  it("prefers video for an admin reviewer when a document is listed first", () => {
    const documentFirst = [
      { ...files[1], lessonId: "lesson-1" },
      files[0],
    ];
    expect(selectPreviewFileId(documentFirst, "lesson-1", true)).toBe("private-video");
  });

  it("keeps ordinary free-preview behavior unchanged", () => {
    expect(selectPreviewFileId(files, "lesson-2")).toBe("free-document");
  });
});
