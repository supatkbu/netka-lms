import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { randomUUID } from "crypto";
import { DiscussionAttachment, DiscussionAttachmentType } from "./discussion-attachment.entity";
import { MinioStorageClient } from "../common/storage/minio.client";
import { filenameLooksSensitive } from "./secret-pattern-scanner";

const MAX_SIZE = 25 * 1024 * 1024; // 25MB — screenshots/logs/PDFs, not full lesson videos

@Injectable()
export class DiscussionAttachmentService {
  constructor(
    @InjectRepository(DiscussionAttachment) private repo: Repository<DiscussionAttachment>,
    private storage: MinioStorageClient
  ) {}

  async upload(
    input: { topicId?: string; replyId?: string; attachmentType?: DiscussionAttachmentType },
    file: Express.Multer.File | undefined,
    uploadedBy: string,
    uploadedByDisplayName: string | undefined
  ): Promise<DiscussionAttachment> {
    if (!file) throw new BadRequestException("กรุณาแนบไฟล์");
    if (!input.topicId && !input.replyId) throw new BadRequestException("ต้องระบุ topicId หรือ replyId อย่างใดอย่างหนึ่ง");
    if (file.size > MAX_SIZE) throw new BadRequestException("ไฟล์มีขนาดใหญ่เกินไป (สูงสุด 25MB)");

    const parentId = input.topicId ?? input.replyId;
    const storageKey = `${parentId}/${randomUUID()}-${file.originalname}`;
    await this.storage.upload(storageKey, file.buffer, file.mimetype);

    return this.repo.save(
      this.repo.create({
        topicId: input.topicId,
        replyId: input.replyId,
        storageKey,
        fileName: file.originalname,
        mimeType: file.mimetype,
        fileSizeBytes: file.size,
        attachmentType: input.attachmentType ?? "other",
        uploadedBy,
        uploadedByDisplayName,
        flaggedForSensitiveInfo: filenameLooksSensitive(file.originalname),
      })
    );
  }

  async listFor(topicId?: string, replyId?: string): Promise<DiscussionAttachment[]> {
    if (topicId) return this.repo.findBy({ topicId });
    if (replyId) return this.repo.findBy({ replyId });
    return [];
  }

  async getDownloadStream(attachmentId: string) {
    const file = await this.repo.findOneBy({ attachmentId });
    if (!file) throw new NotFoundException("ไม่พบไฟล์แนบนี้");
    const stream = await this.storage.getStream(file.storageKey);
    return { file, stream };
  }

  async remove(attachmentId: string): Promise<void> {
    const file = await this.repo.findOneBy({ attachmentId });
    if (!file) throw new NotFoundException("ไม่พบไฟล์แนบนี้");
    await this.storage.remove(file.storageKey);
    await this.repo.delete(attachmentId);
  }
}
