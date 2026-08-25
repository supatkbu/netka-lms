import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { randomUUID } from "crypto";
import { DiscussionAttachment, DiscussionAttachmentType } from "./discussion-attachment.entity";
import { DiscussionReply } from "./discussion-reply.entity";
import { MinioStorageClient } from "../common/storage/minio.client";
import { filenameLooksSensitive } from "./secret-pattern-scanner";
import { sanitizeDiscussionFileName } from "./discussion-content-sanitizer";
import { DiscussionTopicService } from "./discussion-topic.service";

const MAX_SIZE = 25 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "text/plain", "application/pdf", "application/json"]);

@Injectable()
export class DiscussionAttachmentService {
  constructor(
    @InjectRepository(DiscussionAttachment) private repo: Repository<DiscussionAttachment>,
    @InjectRepository(DiscussionReply) private replyRepo: Repository<DiscussionReply>,
    private storage: MinioStorageClient,
    private topics: DiscussionTopicService
  ) {}

  private async assertParentVisible(topicId: string | undefined, replyId: string | undefined, userId: string, roles: string[]): Promise<void> {
    let resolvedTopicId = topicId;
    if (!resolvedTopicId && replyId) {
      const reply = await this.replyRepo.findOneBy({ replyId });
      if (!reply) throw new NotFoundException("ไม่พบคำตอบของไฟล์แนบนี้");
      resolvedTopicId = reply.topicId;
    }
    if (!resolvedTopicId) throw new BadRequestException("ไม่พบกระทู้ของไฟล์แนบ");
    const topic = await this.topics.findById(resolvedTopicId);
    if (!topic || !(await this.topics.canView(userId, roles, topic))) {
      throw new ForbiddenException("ไม่มีสิทธิ์เข้าถึงไฟล์แนบนี้");
    }
  }

  async upload(
    input: { topicId?: string; replyId?: string; attachmentType?: DiscussionAttachmentType },
    file: Express.Multer.File | undefined,
    uploadedBy: string,
    uploadedByDisplayName: string | undefined,
    roles: string[] = []
  ): Promise<DiscussionAttachment> {
    if (!file) throw new BadRequestException("กรุณาแนบไฟล์");
    if (!input.topicId && !input.replyId) throw new BadRequestException("ต้องระบุ topicId หรือ replyId อย่างใดอย่างหนึ่ง");
    if (file.size > MAX_SIZE) throw new BadRequestException("ไฟล์มีขนาดใหญ่เกินไป (สูงสุด 25MB)");
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) throw new BadRequestException("ชนิดไฟล์แนบไม่ได้รับอนุญาต");
    await this.assertParentVisible(input.topicId, input.replyId, uploadedBy, roles);

    const fileName = sanitizeDiscussionFileName(file.originalname);
    const parentId = input.topicId ?? input.replyId;
    const storageKey = `${parentId}/${randomUUID()}-${fileName}`;
    await this.storage.upload(storageKey, file.buffer, file.mimetype);
    return this.repo.save(this.repo.create({
      topicId: input.topicId,
      replyId: input.replyId,
      storageKey,
      fileName,
      mimeType: file.mimetype,
      fileSizeBytes: file.size,
      attachmentType: input.attachmentType ?? "other",
      uploadedBy,
      uploadedByDisplayName,
      flaggedForSensitiveInfo: filenameLooksSensitive(fileName),
    }));
  }

  async listFor(topicId: string | undefined, replyId: string | undefined, userId: string, roles: string[]): Promise<DiscussionAttachment[]> {
    await this.assertParentVisible(topicId, replyId, userId, roles);
    if (topicId) return this.repo.findBy({ topicId });
    if (replyId) return this.repo.findBy({ replyId });
    return [];
  }

  async getDownloadStream(attachmentId: string, userId: string, roles: string[]) {
    const file = await this.repo.findOneBy({ attachmentId });
    if (!file) throw new NotFoundException("ไม่พบไฟล์แนบนี้");
    await this.assertParentVisible(file.topicId, file.replyId, userId, roles);
    const stream = await this.storage.getStream(file.storageKey);
    return { file, stream };
  }

  async remove(attachmentId: string, userId: string, roles: string[]): Promise<void> {
    const file = await this.repo.findOneBy({ attachmentId });
    if (!file) throw new NotFoundException("ไม่พบไฟล์แนบนี้");
    if (file.uploadedBy !== userId && !roles?.includes("admin")) throw new ForbiddenException("ลบไฟล์แนบได้เฉพาะผู้อัปโหลดหรือแอดมิน");
    await this.storage.remove(file.storageKey);
    await this.repo.delete(attachmentId);
  }
}
