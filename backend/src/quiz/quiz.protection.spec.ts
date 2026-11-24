import { QuizService } from "./quiz.service";
import { clearPdpaExamCourseCache } from "../common/pdpa-exam-course";

// ระดับการป้องกันแบบทดสอบ: ข้อสอบเดิมได้ light, วิชา PDPA ต้องเป็น off เสมอ และไม่เก็บเหตุการณ์

function build(opts: { code?: string; level?: any }) {
  const quiz = {
    quizId: "q1",
    courseId: "c1",
    status: "published",
    protectionLevel: opts.level,
    questions: [],
    questionsPerSet: 20,
  };
  const quizRepo = { findOneBy: jest.fn().mockResolvedValue(quiz) };
  const stored: any[] = [];
  const eventRepo = {
    count: jest.fn().mockResolvedValue(0),
    create: jest.fn((x: any) => x),
    save: jest.fn(async (rows: any[]) => {
      stored.push(...rows);
      return rows;
    }),
    find: jest.fn().mockResolvedValue([]),
  };
  const courses = { get: jest.fn().mockResolvedValue({ courseId: "c1", code: opts.code ?? "NDPP100", title: "T" }) };
  const svc = new QuizService(
    quizRepo as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    courses as any,
    {} as any,
    {} as any,
    {} as any,
    eventRepo as any
  );
  return { svc, quiz, eventRepo, stored };
}

beforeEach(() => clearPdpaExamCourseCache());

describe("effectiveProtection", () => {
  it("ข้อสอบทั่วไปใช้ค่าที่ตั้งไว้", async () => {
    expect(await build({ level: "light" }).svc.effectiveProtection({ courseId: "c1", protectionLevel: "light" } as any)).toBe("light");
    expect(await build({ level: "full" }).svc.effectiveProtection({ courseId: "c1", protectionLevel: "full" } as any)).toBe("full");
    expect(await build({ level: "off" }).svc.effectiveProtection({ courseId: "c1", protectionLevel: "off" } as any)).toBe("off");
  });

  it("ค่าที่ว่างหรือไม่รู้จักถือเป็น light", async () => {
    const { svc } = build({});
    expect(await svc.effectiveProtection({ courseId: "c1", protectionLevel: undefined } as any)).toBe("light");
    expect(await svc.effectiveProtection({ courseId: "c1", protectionLevel: "weird" } as any)).toBe("light");
  });

  it("วิชา PDPA เป็น off เสมอ แม้ตั้งเป็น light หรือ full", async () => {
    for (const level of ["light", "full"]) {
      const { svc } = build({ code: "PDPA-EXAM", level });
      expect(await svc.effectiveProtection({ courseId: "c1", protectionLevel: level } as any)).toBe("off");
    }
  });
});

describe("learnerProtection", () => {
  it("ส่งเวลาต่อข้อเฉพาะข้อสอบระดับ full", async () => {
    expect(await build({ level: "full" }).svc.learnerProtection({ courseId: "c1", protectionLevel: "full", secondsPerQuestion: 45 } as any)).toEqual({
      protectionLevel: "full",
      secondsPerQuestion: 45,
    });
    expect(await build({ level: "light" }).svc.learnerProtection({ courseId: "c1", protectionLevel: "light", secondsPerQuestion: 45 } as any)).toEqual({
      protectionLevel: "light",
    });
  });

  it("ไม่ส่งเวลาต่อข้อเมื่อไม่ได้ตั้ง หรือน้อยกว่า 5 วินาที", async () => {
    const { svc } = build({ level: "full" });
    expect(await svc.learnerProtection({ courseId: "c1", protectionLevel: "full", secondsPerQuestion: null } as any)).toEqual({ protectionLevel: "full" });
    expect(await svc.learnerProtection({ courseId: "c1", protectionLevel: "full", secondsPerQuestion: 2 } as any)).toEqual({ protectionLevel: "full" });
  });

  it("วิชา PDPA ไม่มีเวลาต่อข้อ แม้ตั้งไว้", async () => {
    const { svc } = build({ code: "PDPA-EXAM", level: "full" });
    expect(await svc.learnerProtection({ courseId: "c1", protectionLevel: "full", secondsPerQuestion: 45 } as any)).toEqual({ protectionLevel: "off" });
  });
});

describe("recordEvents", () => {
  const ev = (type: string, extra: any = {}) => ({ type, ...extra });

  it("เก็บเฉพาะชนิดที่รู้จัก และตัดข้อความยาวเกิน 200 ตัวอักษร", async () => {
    const { svc, stored } = build({ level: "light" });
    const res = await svc.recordEvents("c1", "u1", "d1", [
      ev("tab_hidden"),
      ev("not_a_real_type"),
      ev("copy_attempt", { detail: "x".repeat(500), questionNo: 3 }),
    ]);
    expect(res.stored).toBe(2);
    expect(stored.map((r) => r.type)).toEqual(["tab_hidden", "copy_attempt"]);
    expect(stored[1].detail).toHaveLength(200);
    expect(stored[1].questionNo).toBe(3);
  });

  it("ไม่เก็บอะไรเลยสำหรับวิชา PDPA", async () => {
    const { svc, eventRepo } = build({ code: "PDPA-EXAM", level: "light" });
    expect(await svc.recordEvents("c1", "u1", undefined, [ev("tab_hidden")])).toEqual({ stored: 0 });
    expect(eventRepo.save).not.toHaveBeenCalled();
  });

  it("ไม่เก็บเมื่อข้อสอบปิดการป้องกัน", async () => {
    const { svc, eventRepo } = build({ level: "off" });
    expect(await svc.recordEvents("c1", "u1", undefined, [ev("tab_hidden")])).toEqual({ stored: 0 });
    expect(eventRepo.save).not.toHaveBeenCalled();
  });

  it("จำกัด 100 เหตุการณ์ต่อคำขอ และหยุดเมื่อครบ 2000 ต่อคนต่อวิชา", async () => {
    const a = build({ level: "light" });
    const many = Array.from({ length: 250 }, () => ev("tab_hidden"));
    expect((await a.svc.recordEvents("c1", "u1", undefined, many)).stored).toBe(100);

    const b = build({ level: "light" });
    b.eventRepo.count.mockResolvedValue(1995);
    expect((await b.svc.recordEvents("c1", "u1", undefined, many)).stored).toBe(5);

    const c = build({ level: "light" });
    c.eventRepo.count.mockResolvedValue(2000);
    expect((await c.svc.recordEvents("c1", "u1", undefined, many)).stored).toBe(0);
  });

  it("counted=false ถูกเก็บไว้เป็นไม่นับ และเวลาที่ผิดปกติถูกแทนด้วยเวลาปัจจุบัน", async () => {
    const { svc, stored } = build({ level: "light" });
    const before = Date.now();
    await svc.recordEvents("c1", "u1", undefined, [ev("window_blur", { counted: false, at: 1 })]);
    expect(stored[0].counted).toBe(false);
    expect(stored[0].occurredAt.getTime()).toBeGreaterThanOrEqual(before);
  });
});
