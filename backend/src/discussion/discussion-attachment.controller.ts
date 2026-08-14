import {
  Body, Controller, Delete, Get, Param, Post, Query, Req, Res, UploadedFile, UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { DiscussionAttachmentService } from "./discussion-attachment.service";

@Controller("discussion/attachments")
export class DiscussionAttachmentController {
  constructor(private readonly service: DiscussionAttachmentService) {}

  @Get()
  list(@Query("topicId") topicId: string | undefined, @Query("replyId") replyId: string | undefined) {
    return this.service.listFor(topicId, replyId);
  }

  @Post()
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 25 * 1024 * 1024 } }))
  upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: { topicId?: string; replyId?: string; attachmentType?: string; uploadedByDisplayName?: string },
    @Req() req: any
  ) {
    return this.service.upload(dto as any, file, req.user?.sub, dto?.uploadedByDisplayName);
  }

  @Get(":id/download")
  async download(@Param("id") id: string, @Res() res: Response) {
    const { file, stream } = await this.service.getDownloadStream(id);
    res.setHeader("Content-Type", file.mimeType || "application/octet-stream");
    res.setHeader("Content-Disposition", `inline; filename="${file.fileName}"`);
    (stream as any).pipe(res);
  }

  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.service.remove(id);
  }
}
