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
  list(@Query("topicId") topicId: string | undefined, @Query("replyId") replyId: string | undefined, @Req() req: any) {
    return this.service.listFor(topicId, replyId, req.user?.sub, req.user?.roles);
  }

  @Post()
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 25 * 1024 * 1024 } }))
  upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: { topicId?: string; replyId?: string; attachmentType?: string; uploadedByDisplayName?: string },
    @Req() req: any
  ) {
    return this.service.upload(dto as any, file, req.user?.sub, dto?.uploadedByDisplayName, req.user?.roles);
  }

  @Get(":id/download")
  async download(@Param("id") id: string, @Req() req: any, @Res() res: Response) {
    const { file, stream } = await this.service.getDownloadStream(id, req.user?.sub, req.user?.roles);
    res.setHeader("Content-Type", file.mimeType || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    (stream as any).pipe(res);
  }

  @Delete(":id")
  remove(@Param("id") id: string, @Req() req: any) {
    return this.service.remove(id, req.user?.sub, req.user?.roles);
  }
}
