import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectDataSource, InjectRepository } from "@nestjs/typeorm";
import { DataSource, In, Repository } from "typeorm";
import { TrainingSession } from "./training-session.entity";
import { TrainingSessionBooking } from "./training-session-booking.entity";
import { NotificationsService } from "../notifications/notifications.service";
import { displayName, KeycloakAdminClient } from "../common/keycloak/keycloak-admin.client";
// Real module's service (not entity-only) — see training-sessions.module.ts's
// comment on why TrainingSessionsModule -> ContentModule is safe (the
// opposite direction is what's circular, see content.module.ts). Used only
// by markAttendance below to push a Lesson completion check the moment an
// admin marks "attended" (§5.4).
import { ContentService } from "../content/content.service";

export interface TrainingSessionWithCounts extends TrainingSession {
  confirmedCount: number;
  waitlistCount: number;
  seatsRemaining: number;
  // The CALLER's own booking on this round, if any — never anyone else's
  // (§6 "ไม่โชว์รายชื่อคนอื่น"). waitlistPosition is 1-based, only set while
  // status is "waitlisted".
  myBooking: { bookingId: string; status: TrainingSessionBooking["status"]; waitlistPosition?: number } | null;
}

@Injectable()
export class TrainingSessionsService {
  constructor(
    @InjectRepository(TrainingSession) private sessionRepo: Repository<TrainingSession>,
    @InjectRepository(TrainingSessionBooking) private bookingRepo: Repository<TrainingSessionBooking>,
    @InjectDataSource() private dataSource: DataSource,
    private notifications: NotificationsService,
    private keycloakAdmin: KeycloakAdminClient,
    private contentService: ContentService
  ) {}

  async create(input: {
    courseId: string;
    lessonId: string;
    title: string;
    startAt: string;
    endAt?: string;
    location: string;
    capacity: number;
    instructor?: string;
    createdBy: string;
    createdByDisplayName?: string;
  }): Promise<TrainingSession> {
    return this.sessionRepo.save(
      this.sessionRepo.create({
        courseId: input.courseId,
        lessonId: input.lessonId,
        title: input.title,
        startAt: new Date(input.startAt),
        endAt: input.endAt ? new Date(input.endAt) : undefined,
        location: input.location,
        capacity: input.capacity,
        instructor: input.instructor,
        createdBy: input.createdBy,
        createdByDisplayName: input.createdByDisplayName,
      })
    );
  }

  // PATCH /training-sessions/:id — plain field edits (title/startAt/endAt/
  // location/capacity) OR admin cancellation of the whole round
  // (status:"cancelled", §8 "Admin ยกเลิกทั้งรอบ"). The cancel branch is the
  // one that needs the transaction+lock (mutates every active booking under
  // it and fires a notification per affected learner); plain field edits
  // don't touch bookings at all, so they're a simple update with no lock
  // needed.
  async update(
    sessionId: string,
    dto: Partial<{ title: string; startAt: string; endAt: string | null; location: string; capacity: number; instructor: string; status: "cancelled" }>
  ): Promise<TrainingSession> {
    if (dto.status === "cancelled") {
      return this.cancelWholeSession(sessionId);
    }

    const session = await this.sessionRepo.findOneBy({ sessionId });
    if (!session) throw new NotFoundException("ไม่พบรอบอบรมนี้");
    if (dto.title !== undefined) session.title = dto.title;
    if (dto.startAt !== undefined) session.startAt = new Date(dto.startAt);
    if (dto.endAt !== undefined) session.endAt = dto.endAt ? new Date(dto.endAt) : undefined;
    if (dto.location !== undefined) session.location = dto.location;
    if (dto.capacity !== undefined) session.capacity = dto.capacity;
    if (dto.instructor !== undefined) session.instructor = dto.instructor;
    return this.sessionRepo.save(session);
  }

  // §8 "Admin ยกเลิกทั้งรอบ (ไม่ใช่ผู้เรียนยกเลิกเอง)" — locks the session row
  // (same pessimistic_write as book/cancel below, so this can't race a
  // learner booking/cancelling the same round at the same instant), flips
  // every still-active booking (confirmed + waitlisted) to "cancelled", and
  // notifies each of those learners individually — everyone actually
  // affected, not just whoever happened to have a confirmed seat.
  private async cancelWholeSession(sessionId: string): Promise<TrainingSession> {
    const { session, affected } = await this.dataSource.transaction(async (manager) => {
      const sessionRepo = manager.getRepository(TrainingSession);
      const bookingRepo = manager.getRepository(TrainingSessionBooking);

      const session = await sessionRepo
        .createQueryBuilder("s")
        .setLock("pessimistic_write")
        .where("s.sessionId = :sessionId", { sessionId })
        .getOne();
      if (!session) throw new NotFoundException("ไม่พบรอบอบรมนี้");

      session.status = "cancelled";
      await sessionRepo.save(session);

      const affected = await bookingRepo.find({ where: { sessionId, status: In(["confirmed", "waitlisted"]) } });
      for (const booking of affected) booking.status = "cancelled";
      if (affected.length > 0) await bookingRepo.save(affected);

      return { session, affected };
    });

    const cancelledAt = Date.now();
    await Promise.all(
      affected.map((booking) =>
        this.notifications.notifyTrainingSessionEvent({
          userId: booking.userId,
          type: "training_session_cancelled",
          message: `รอบอบรม "${session.title}" ที่คุณจอง/รอคิวไว้ถูกยกเลิกโดยผู้ดูแลระบบ`,
          courseId: session.courseId,
          dedupeKey: `${booking.userId}::training_session_cancelled::${booking.bookingId}::${cancelledAt}`,
        })
      )
    );

    return session;
  }

  async remove(sessionId: string): Promise<void> {
    await this.cancelWholeSession(sessionId);
  }

  // Real hard delete — distinct from remove()/cancelWholeSession() above,
  // which only ever soft-cancel (status:"cancelled", row stays forever).
  // Admins asked for a way to actually clear a round off the list once it's
  // already cancelled (see admin/training-sessions/page.tsx's "ยกเลิกทั้ง
  // รอบแล้ว" rounds that had no way to go away). Deliberately restricted to
  // already-cancelled rounds only: a round that's still "scheduled" must be
  // cancelled first (which notifies every affected learner and voids their
  // bookings) — deleting a live round out from under people with confirmed
  // seats, with no notification at all, is exactly the kind of destructive
  // shortcut this guard exists to block. Bookings are deleted along with the
  // session (a cancelled round's bookings carry no ongoing meaning once the
  // round itself is gone), same pessimistic-write-then-delete shape as
  // cancelWholeSession so this can't race a concurrent cancel/book.
  async deleteSession(sessionId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const sessionRepo = manager.getRepository(TrainingSession);
      const bookingRepo = manager.getRepository(TrainingSessionBooking);

      const session = await sessionRepo
        .createQueryBuilder("s")
        .setLock("pessimistic_write")
        .where("s.sessionId = :sessionId", { sessionId })
        .getOne();
      if (!session) throw new NotFoundException("ไม่พบรอบอบรมนี้");
      if (session.status !== "cancelled") {
        throw new BadRequestException("ลบรอบอบรมได้เฉพาะรอบที่ยกเลิกทั้งรอบแล้วเท่านั้น — กด \"ยกเลิกทั้งรอบ\" ก่อน");
      }

      await bookingRepo.delete({ sessionId });
      await sessionRepo.delete({ sessionId });
    });
  }

  // GET /training-sessions?lessonId= — every scheduled round for a Lesson,
  // seat counts computed live (not a denormalized counter column, so it can
  // never drift out of sync with the real booking rows), plus the caller's
  // OWN booking status/waitlist position folded in so the learner-facing
  // picker (learning/[id]/page.tsx §7.2) doesn't need a second request per
  // round just to know "have I already booked this one".
  async listForLesson(lessonId: string, callerId?: string): Promise<TrainingSessionWithCounts[]> {
    const sessions = await this.sessionRepo.find({ where: { lessonId }, order: { startAt: "ASC" } });
    return this.attachCounts(sessions, callerId);
  }

  // GET /training-sessions?courseId= — same shape as listForLesson above but
  // scoped to every round under the whole course (across every Workshop
  // Lesson it has, not just one), added so the course detail page
  // (course/[id]/page.tsx) can surface a "จองรอบอบรม" section before the
  // learner ever drills into a specific Lesson in the player. TrainingSession
  // already carries its own courseId column (see training-session.entity.ts)
  // so this is a direct query, no join through Lesson/Chapter needed.
  async listForCourse(courseId: string, callerId?: string): Promise<TrainingSessionWithCounts[]> {
    const sessions = await this.sessionRepo.find({ where: { courseId }, order: { startAt: "ASC" } });
    return this.attachCounts(sessions, callerId);
  }

  // Admin landing-page helper: return every round that is still open at
  // the round level. The frontend prefers the nearest future round and uses
  // its courseId/lessonId to preselect the two filters when the page opens.
  async listScheduledForAdmin(callerId?: string): Promise<TrainingSessionWithCounts[]> {
    const sessions = await this.sessionRepo.find({ where: { status: "scheduled" }, order: { startAt: "ASC" } });
    return this.attachCounts(sessions, callerId);
  }

  // Shared by listForLesson/listForCourse — folds in live seat counts + the
  // caller's own booking (never anyone else's, §6 "ไม่โชว์รายชื่อคนอื่น") for
  // whatever set of sessions the caller already fetched.
  private async attachCounts(sessions: TrainingSession[], callerId?: string): Promise<TrainingSessionWithCounts[]> {
    if (sessions.length === 0) return [];
    const bookings = await this.bookingRepo.find({ where: { sessionId: In(sessions.map((s) => s.sessionId)) } });

    return sessions.map((session) => {
      const forSession = bookings.filter((b) => b.sessionId === session.sessionId);
      const confirmed = forSession.filter((b) => b.status === "confirmed");
      const waitlisted = forSession
        .filter((b) => b.status === "waitlisted")
        .sort((a, b) => a.bookedAt.getTime() - b.bookedAt.getTime());

      const mine = callerId ? forSession.find((b) => b.userId === callerId && (b.status === "confirmed" || b.status === "waitlisted")) : undefined;
      const myBooking = mine
        ? {
            bookingId: mine.bookingId,
            status: mine.status,
            waitlistPosition: mine.status === "waitlisted" ? waitlisted.findIndex((b) => b.bookingId === mine.bookingId) + 1 : undefined,
          }
        : null;

      return {
        ...session,
        confirmedCount: confirmed.length,
        waitlistCount: waitlisted.length,
        seatsRemaining: Math.max(0, session.capacity - confirmed.length),
        myBooking,
      };
    });
  }

  // §5.1 — real transaction + row lock on the session, so two learners
  // racing for the literal last seat can never both land "confirmed": the
  // second transaction blocks on the lock until the first commits, then
  // re-reads confirmedCount and correctly sees the seat is gone.
  async book(sessionId: string, userId: string, userDisplayName?: string): Promise<TrainingSessionBooking> {
    const result = await this.dataSource.transaction(async (manager) => {
      const sessionRepo = manager.getRepository(TrainingSession);
      const bookingRepo = manager.getRepository(TrainingSessionBooking);

      const session = await sessionRepo
        .createQueryBuilder("s")
        .setLock("pessimistic_write")
        .where("s.sessionId = :sessionId", { sessionId })
        .getOne();
      if (!session) throw new NotFoundException("ไม่พบรอบอบรมนี้");
      if (session.status !== "scheduled") throw new BadRequestException("รอบอบรมนี้ถูกยกเลิกไปแล้ว");
      if (session.startAt.getTime() <= Date.now()) throw new BadRequestException("รอบอบรมนี้เริ่มไปแล้ว ไม่สามารถจองได้");

      // §5.1 "จองสอง-รอบพร้อมกันของ lesson เดียวกัน" — one active
      // (confirmed/waitlisted) booking per Lesson at a time, across ALL of
      // that Lesson's rounds, not just this one.
      const siblingSessions = await sessionRepo.find({ where: { lessonId: session.lessonId } });
      const siblingIds = siblingSessions.map((s) => s.sessionId).filter((id) => id !== sessionId);
      if (siblingIds.length > 0) {
        const activeElsewhere = await bookingRepo.findOne({
          where: { userId, sessionId: In(siblingIds), status: In(["confirmed", "waitlisted"]) },
        });
        if (activeElsewhere) {
          throw new BadRequestException("คุณมีการจอง/รอคิวรอบอื่นของ Lesson นี้อยู่แล้ว — กรุณายกเลิกก่อนจองรอบใหม่");
        }
      }

      // Unique (sessionId, userId) — an existing row for THIS session means
      // either "already booked" (reject) or "previously cancelled/no_show,
      // rebooking now" (reuse the row; a second INSERT would violate the
      // unique index anyway).
      const existing = await bookingRepo.findOneBy({ sessionId, userId });
      if (existing?.status === "confirmed" || existing?.status === "waitlisted") {
        throw new BadRequestException("คุณจองรอบนี้ไว้แล้ว");
      }
      if (existing?.status === "attended") {
        throw new BadRequestException("คุณเข้าร่วมรอบนี้และถูกเช็คชื่อแล้ว");
      }

      const confirmedCount = await bookingRepo.count({ where: { sessionId, status: "confirmed" } });
      const willConfirm = confirmedCount < session.capacity;
      const bookedAt = new Date();

      const saved = await bookingRepo.save(
        bookingRepo.create({
          ...(existing ?? {}),
          sessionId,
          userId,
          userDisplayName,
          status: willConfirm ? "confirmed" : "waitlisted",
          bookedAt,
          promotedAt: undefined,
          decidedAt: undefined,
        })
      );

      return { session, saved, willConfirm };
    });

    await this.notifications.notifyTrainingSessionEvent({
      userId,
      type: result.willConfirm ? "training_session_booked" : "training_session_waitlisted",
      message: result.willConfirm
        ? `จองรอบอบรม "${result.session.title}" สำเร็จ — ยืนยันที่นั่งแล้ว`
        : `รอบอบรม "${result.session.title}" เต็มแล้ว — คุณอยู่ในคิวรอ (waitlist)`,
      courseId: result.session.courseId,
      dedupeKey: `${userId}::${result.willConfirm ? "training_session_booked" : "training_session_waitlisted"}::${result.saved.bookingId}::${result.saved.bookedAt.getTime()}`,
    });

    return result.saved;
  }

  // §5.2 — cancel the caller's own booking, then (only when they were
  // holding a confirmed seat, not just waiting) auto-promote the
  // longest-waiting waitlisted booking into it. Locking the session row for
  // the duration of this transaction is what makes "two people cancel at
  // the exact same moment" safe — the second cancel's promotion query can't
  // run until the first one's already committed its promotion, so the same
  // waitlisted learner can never get promoted twice.
  async cancel(sessionId: string, userId: string): Promise<void> {
    const promoted = await this.dataSource.transaction(async (manager) => {
      const sessionRepo = manager.getRepository(TrainingSession);
      const bookingRepo = manager.getRepository(TrainingSessionBooking);

      const session = await sessionRepo
        .createQueryBuilder("s")
        .setLock("pessimistic_write")
        .where("s.sessionId = :sessionId", { sessionId })
        .getOne();
      if (!session) throw new NotFoundException("ไม่พบรอบอบรมนี้");

      const booking = await bookingRepo.findOneBy({ sessionId, userId });
      if (!booking || (booking.status !== "confirmed" && booking.status !== "waitlisted")) {
        throw new BadRequestException("ไม่พบการจองที่ใช้งานอยู่ของคุณในรอบนี้");
      }

      const wasConfirmed = booking.status === "confirmed";
      booking.status = "cancelled";
      await bookingRepo.save(booking);

      await this.notifications.notifyTrainingSessionEvent({
        userId,
        type: "training_session_cancelled",
        message: `คุณยกเลิกการจองรอบอบรม "${session.title}" แล้ว`,
        courseId: session.courseId,
        dedupeKey: `${userId}::training_session_cancelled::${booking.bookingId}::${Date.now()}`,
      });

      if (!wasConfirmed) return null;

      const nextWaitlisted = await bookingRepo.findOne({
        where: { sessionId, status: "waitlisted" },
        order: { bookedAt: "ASC" },
      });
      if (!nextWaitlisted) return null;

      nextWaitlisted.status = "confirmed";
      nextWaitlisted.promotedAt = new Date();
      await bookingRepo.save(nextWaitlisted);
      return { userId: nextWaitlisted.userId, bookingId: nextWaitlisted.bookingId, promotedAt: nextWaitlisted.promotedAt, title: session.title, courseId: session.courseId };
    });

    if (promoted) {
      await this.notifications.notifyTrainingSessionEvent({
        userId: promoted.userId,
        type: "training_session_promoted",
        message: `มีที่นั่งว่างในรอบอบรม "${promoted.title}" — คุณถูกเลื่อนจากคิวรอเป็นยืนยันที่นั่งแล้วโดยอัตโนมัติ`,
        courseId: promoted.courseId,
        dedupeKey: `${promoted.userId}::training_session_promoted::${promoted.bookingId}::${promoted.promotedAt.getTime()}`,
      });
    }
  }

  // GET /training-sessions/:id/bookings (admin) — full roster, real names,
  // every status (confirmed/waitlisted/cancelled/attended/no_show) so the
  // admin UI can group them (§7.1).
  async listBookings(sessionId: string): Promise<(TrainingSessionBooking & { userDisplayName?: string })[]> {
    const bookings = await this.bookingRepo.find({ where: { sessionId }, order: { bookedAt: "ASC" } });
    if (bookings.length === 0) return bookings;

    // Older bookings may contain only the Keycloak UUID. Resolve the latest
    // employee name from the directory at read time, while preserving the
    // name stored at booking time if the directory is temporarily
    // unavailable or the employee has since been removed.
    let nameById = new Map<string, string>();
    try {
      const users = await this.keycloakAdmin.listAllUsers();
      nameById = new Map(users.map((user) => [user.id, displayName(user)]));
    } catch {
      // The roster itself remains available during a Keycloak Admin outage.
    }

    return bookings.map((booking) => ({
      ...booking,
      userDisplayName: nameById.get(booking.userId) ?? (booking.userDisplayName?.trim() || undefined),
    }));
  }

  // §5.3 / §8 "Mark attendance ก่อนวันงานจริง" — admin-only, only for rows
  // that actually hold a confirmed seat (a waitlisted/cancelled booking was
  // never really "there" to be marked present or absent), and only once the
  // real session date has passed — rejected server-side even if the
  // frontend's disabled-button guard is somehow bypassed.
  async markAttendance(sessionId: string, bookingId: string, status: "attended" | "no_show"): Promise<TrainingSessionBooking> {
    const session = await this.sessionRepo.findOneBy({ sessionId });
    if (!session) throw new NotFoundException("ไม่พบรอบอบรมนี้");
    if (session.startAt.getTime() > Date.now()) {
      throw new BadRequestException("ยังไม่ถึงวันที่จัดอบรมจริง — เช็คชื่อได้หลังจากรอบอบรมเริ่มแล้วเท่านั้น");
    }

    const booking = await this.bookingRepo.findOneBy({ bookingId });
    if (!booking || booking.sessionId !== sessionId) throw new NotFoundException("ไม่พบการจองนี้ในรอบอบรมนี้");
    if (booking.status !== "confirmed") {
      throw new BadRequestException("เช็คชื่อได้เฉพาะผู้ที่ยืนยันที่นั่งไว้ (confirmed) เท่านั้น");
    }

    booking.status = status;
    booking.decidedAt = new Date();
    const saved = await this.bookingRepo.save(booking);

    // §5.4 push side — the moment an admin marks a booking "attended", check
    // this Lesson's completionRule right now rather than waiting for one to
    // happen on its own. Unlike quiz_score (learner submits their own quiz,
    // see LegacyLearningView.tsx's post-submit re-check) or watch_percent
    // (learner's own video ticks), there is no learner-side client event to
    // hook a re-check onto here at all — the triggering action happens on
    // the ADMIN's session, on a completely different page the learner may
    // never visit again. Without this call, ContentService.updateLessonProgress
    // (and its "session_attendance" case, which independently re-derives the
    // same "attended" fact via checkSessionAttendanceSatisfied) would simply
    // never run for this user+lesson, and the Lesson would never actually
    // unlock the next one despite the roster correctly showing "attended".
    // Deliberately one-directional: marking "no_show" does NOT call this, and
    // correcting an earlier "attended" back to "no_show" does NOT revoke an
    // already-created LessonProgress row — that admin-error edge case is left
    // to the existing "รีเซ็ตความคืบหน้า" admin flow (content.controller.ts's
    // chapters/reset), not handled automatically here (confirmed scope).
    if (status === "attended") {
      await this.contentService.updateLessonProgress(booking.userId, session.lessonId, session.courseId);
    }

    return saved;
  }

  // §5.4 — "has this user actually attended a real round of this Lesson".
  // NOT what ContentService.updateLessonProgress's "session_attendance" case
  // actually calls for its own PULL-side check, despite the design doc's
  // original pseudocode suggesting `this.trainingSessions.hasAttendedRecord(...)`
  // — injecting TrainingSessionsService INTO ContentService would make
  // ContentModule depend on TrainingSessionsModule, which depends on
  // NotificationsModule, which depends on TeamModule, which already depends
  // on ContentModule: a real circular module dependency (confirmed at
  // runtime, see content.module.ts's comment). ContentService instead
  // reimplements this exact query locally via entity-only repo injection
  // (checkSessionAttendanceSatisfied), same pattern as its
  // checkQuizScoreSatisfied. That reimplementation is still what actually
  // gates a normal `POST /content/lessons/:id/progress` call (e.g. a stale
  // page reload re-checking every Lesson) — this file only ever calls INTO
  // ContentService (the safe direction, see markAttendance above and
  // training-sessions.module.ts's comment), never the reverse. Kept here
  // anyway as the service-level API for any other caller that isn't inside
  // that same dependency chain.
  async hasAttendedRecord(userId: string, lessonId: string): Promise<boolean> {
    const sessions = await this.sessionRepo.find({ where: { lessonId } });
    if (sessions.length === 0) return false;
    const attended = await this.bookingRepo.findOne({
      where: { userId, sessionId: In(sessions.map((s) => s.sessionId)), status: "attended" },
    });
    return !!attended;
  }
}
