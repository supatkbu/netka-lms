import { Controller, ForbiddenException, Get, Param, Query, Req, Res } from "@nestjs/common";
import { Response } from "express";
import { CertificatesService } from "./certificates.service";
import { Public } from "../auth/public.decorator";

// GET /certificates?userId=       — a learner's earned certificates
// GET /certificates/:id/pdf       — the actual downloadable PDF
// GET /certificates/verify/:code  — public verification (Workflow 29), no
//                                    login required (see frontend/verify page)
@Controller("certificates")
export class CertificatesController {
  constructor(private readonly service: CertificatesService) {}

  // Previously no ownership check — any logged-in user could pass ANY
  // userId and list that user's earned certificates.
  @Get()
  findForUser(@Query("userId") userId: string, @Req() req: any) {
    const isAdmin = req.user?.roles?.includes("admin");
    if (!isAdmin && req.user?.sub !== userId) {
      throw new ForbiddenException("ดูใบประกาศนียบัตรของผู้อื่นไม่ได้");
    }
    return this.service.findForUser(userId);
  }

  // Must be registered before ":id/pdf"-style dynamic routes below so
  // "verify" as a literal segment isn't swallowed by a `:id` param matcher —
  // not an issue here since this is its own top-level segment, but kept
  // first for readability alongside the other routes.
  @Get("verify/:code")
  @Public()
  async verify(@Param("code") code: string) {
    const cert = await this.service.findByVerificationCode(code);
    return {
      valid: true,
      certificateNumber: cert.certificateNumber,
      userDisplayName: cert.userDisplayName,
      courseTitle: cert.courseTitle,
      issuedAt: cert.issuedAt,
      expiresAt: cert.expiresAt,
      expired: cert.expiresAt.getTime() < Date.now(),
    };
  }

  // Previously no ownership check — any logged-in user could pass ANY
  // certificate id and download the PDF (containing another user's full
  // name) just by guessing/enumerating ids. Owning user resolved from the
  // certificate itself first, same pattern as ProfileController's
  // record.userId-then-canActOnBehalfOf checks.
  @Get(":id/pdf")
  async pdf(@Param("id") id: string, @Req() req: any, @Res() res: Response) {
    const cert = await this.service.findOne(id);
    const isAdmin = req.user?.roles?.includes("admin");
    if (!isAdmin && req.user?.sub !== cert.userId) {
      throw new ForbiddenException("ดาวน์โหลดใบประกาศนียบัตรของผู้อื่นไม่ได้");
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${cert.certificateNumber}.pdf"`);
    const doc = await this.service.generatePdf(cert);
    doc.pipe(res);
  }
}
