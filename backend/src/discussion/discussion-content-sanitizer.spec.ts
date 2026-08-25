import { BadRequestException } from "@nestjs/common";
import { sanitizeDiscussionFileName, sanitizeDiscussionText } from "./discussion-content-sanitizer";

describe("discussion content sanitizer", () => {
  it("removes executable markup and dangerous protocols from Thai and English text", () => {
    expect(sanitizeDiscussionText('ทดสอบ <script>alert(1)</script> javascript:open()', "body")).toBe("ทดสอบ alert(1) open()");
  });

  it("normalizes unicode and removes control characters", () => {
    expect(sanitizeDiscussionText("ＡＢＣ\u0000 ทดสอบ", "title")).toBe("ABC ทดสอบ");
  });

  it("rejects content that becomes empty", () => {
    expect(() => sanitizeDiscussionText("<script></script>", "body")).toThrow(BadRequestException);
  });

  it("removes paths and unsafe filename characters", () => {
    expect(sanitizeDiscussionFileName("../หลักฐาน<script>.pdf")).toBe("หลักฐาน_script_.pdf");
  });
});
