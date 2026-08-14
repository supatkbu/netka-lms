import { Injectable } from "@nestjs/common";
import Anthropic from "@anthropic-ai/sdk";
import { ContentService } from "../content/content.service";

export interface QueryResult {
  answer: string;
  sourceReference?: string;
}

@Injectable()
export class AiAssistantService {
  private client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  constructor(private content: ContentService) {}

  /**
   * Content Embedding + Retrieve step (Function Flow module 04).
   * Real, but NOT the semantic pgvector similarity search the original
   * design calls for — that still needs a real embeddings pipeline (see
   * the unused `vector-db` service in docker-compose.yml). This is a
   * genuine keyword-overlap match against each course's real, admin-
   * authored ContentFile metadata (title/description/tags), which is at
   * least the actual content for THIS course rather than one hardcoded
   * paragraph regardless of course/question.
   */
  private async searchCourseContent(courseId: string, question: string): Promise<string[]> {
    const files = await this.content.listContentFilesForCourse(courseId);
    if (files.length === 0) return [`ยังไม่มีเนื้อหาบทเรียนที่อัปโหลดสำหรับรายวิชานี้`];

    const questionWords = question.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
    const score = (text: string) => questionWords.filter((w) => text.toLowerCase().includes(w)).length;

    const ranked = files
      .map((f) => {
        const haystack = [f.title, f.description ?? "", ...(f.tags ?? [])].join(" ");
        return { file: f, score: score(haystack) };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    return ranked.map(
      ({ file }) =>
        `[${file.title}]${file.description ? `: ${file.description}` : ""}`
    );
  }

  async query(courseId: string, question: string): Promise<QueryResult> {
    const contextChunks = await this.searchCourseContent(courseId, question);

    const message: any = await this.client.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 500,
      system:
        "คุณคือ AI Assistant ในระบบ LMS ตอบคำถามของผู้เรียนโดยอ้างอิงจากเนื้อหารายวิชาที่ให้มาเท่านั้น " +
        "ถ้าคำตอบไม่อยู่ในเนื้อหาที่ให้มา ให้บอกตรงๆ ว่าไม่พบข้อมูลในบทเรียนนี้ อย่าเดาเอง",
      messages: [
        {
          role: "user",
          content: `เนื้อหารายวิชาที่เกี่ยวข้อง:\n${contextChunks.join("\n\n")}\n\nคำถามผู้เรียน: ${question}`,
        },
      ],
    } as any);

    const answer = message.content
      .map((block: any) => (block.type === "text" ? block.text : ""))
      .join("\n");

    return { answer, sourceReference: `course:${courseId}` };
  }
}
