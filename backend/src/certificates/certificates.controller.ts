import { Controller, ForbiddenException, Get, Param, Post, Req, Res } from "@nestjs/common";
import { Response } from "express";
import { CertificatesService } from "./certificates.service";
import { Public } from "../auth/public.decorator";
import { Roles } from "../auth/roles.guard";

// GET /certificates/mine           — caller's earned certificates`r`n// GET /certificates/for-user/:userId — admin-authorized preview
// GET /certificates/:id/pdf       — the actual downloadable PDF
// GET /certificates/verify/:code  — public verification (Workflow 29), no
//                                    login required (see frontend/verify page)
@Controller("certificates")
export class CertificatesController {
  constructor(private readonly service: CertificatesService) {}

  // The normal learner route derives its target solely from the verified
  // server-side token. It deliberately has no userId query parameter.
  @Get("mine")
  findMine(@Req() req: any) {
    const userId = req.user?.sub;
    if (!userId) throw new ForbiddenException("ไม่พบตัวตนผู้ใช้งาน");
    return this.service.findForUser(userId);
  }

  // Preview is a distinct, admin-only server-authorized operation. Keeping
  // it separate from /mine prevents a non-admin from changing a user id in a
  // URL to read another employee's certificates.
  @Get("for-user/:userId")
  @Roles("admin")
  findForPreview(@Param("userId") userId: string) {
    return this.service.findForUser(userId);
  }

  // Admin-only queue backing the "อนุมัติใบประกาศนียบัตร" section on
  // frontend/app/(app)/admin/users/[userId]/page.tsx — every course this
  // employee has passed/completed but doesn't have a real (issued)
  // certificate for yet.
  @Get("pending-approvals/:userId")
  @Roles("admin")
  findPendingApprovalsForUser(@Param("userId") userId: string) {
    return this.service.listPendingApprovalsForUser(userId);
  }

  // Central admin queue. Certificate approval used to be discoverable only
  // by opening one employee profile at a time, which made eligible learners
  // easy to miss. Keep the per-user route for profile compatibility and add
  // this explicit all-pending route for the admin menu.
  @Get("pending-approvals")
  @Roles("admin")
  findPendingApprovals() {
    return this.service.listPendingApprovals();
  }

  // Admin-only: turns one pending-approval row into a real, issued
  // Certificate via CertificatesService.approve() (which reuses issue() as-
  // is). req.user.sub is who actually gets recorded as the approver — never
  // trusted from the request body.
  @Post("approvals/:approvalId/approve")
  @Roles("admin")
  approve(@Param("approvalId") approvalId: string, @Req() req: any) {
    return this.service.approve(approvalId, req.user?.sub);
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
      // Still findable (see findByVerificationCode's own reasoning — this
      // returns the row rather than 404ing so a genuinely-issued-then-
      // revoked code reads as "revoked", not "fake/mistyped"), but `valid`
      // now reflects revocation too, not just expiry — a third party
      // scanning this code shouldn't see "valid" for a certificate the
      // learner was reset off of (see CertificatesService.revokeForCourseReset).
      valid: !cert.revoked,
      revoked: cert.revoked,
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
    // A revoked certificate (see CertificatesService.revokeForCourseReset)
    // is already hidden from findForUser's list, but the PDF route is keyed
    // by certificateId, not by list membership — without this, a learner
    // who already had this URL open (or bookmarked it) before their reset
    // could still download a "valid-looking" PDF for a course they no
    // longer show as completed. Admin can still pull it up for audit
    // purposes (e.g. confirming what a since-reset learner actually held).
    if (cert.revoked && !isAdmin) {
      throw new ForbiddenException("ใบประกาศนียบัตรนี้ถูกเพิกถอนแล้ว");
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${cert.certificateNumber}.pdf"`);
    const doc = await this.service.generatePdf(cert);
    doc.pipe(res);
  }
}
