// Skill Workspace (/admin/skill-workspace) — permission strings used both by
// role-tier.module.ts's SEED (default grants per role) and by @Permission(...)
// on skill-workspace.controller.ts.
//
// เอกสารออกแบบต้นฉบับเสนอ key รูปแบบ dot-notation ("skill.view_own",
// "skill.view_all", "skill.assess", "skill.manage_rules") แต่ระบบจริงนี้ไม่มี
// permission catalog แบบ fixed-list คงที่เลย — permissions.service.ts/
// role-tier.module.ts เก็บ permission เป็น "สตริงคำอธิบายภาษาไทยเต็มประโยค" ต่อ
// role โดยตรง (เช่น "มอบหมายรายวิชา", "เข้าถึงกระดานสนทนา") เทียบ string ตรงๆ ใน
// PermissionGuard ไม่มีรูปแบบ key แยกจาก label เลย — จึงแปลง 4 permission ที่
// เอกสารเสนอมาเป็นสตริงไทยตามรูปแบบเดิมของระบบนี้แทน (ไม่ใช้ dot-notation)
//
// หมายเหตุ (ข้อขัดแย้งที่เอกสารต้นฉบับระบุไว้เอง และตั้งใจไม่แก้): "ดู Skill Profile
// ของตนเอง" ถูกให้เฉพาะ role พนักงาน (employee) เท่านั้น — หัวหน้างาน/ผู้บริหาร/
// แอดมิน จึงไม่มีสิทธิ์นี้ (ไม่มี "ดู Skill Profile ของตนเอง" ของตัวเอง) ตามที่เอกสาร
// ต้นฉบับเขียนไว้ตรงๆ ว่าเป็นข้อขัดแย้งที่รอทีมตัดสินใจ ยังไม่ได้แก้ในรอบนี้
export const SKILL_PERM = {
  // skill.view_own (เอกสารเดิม) — employee เท่านั้น ตามที่ระบุไว้ (ดูหมายเหตุด้านบน)
  VIEW_OWN: "ดู Skill Profile ของตนเอง",
  // skill.view_all (เอกสารเดิม) — ขอบเขตต่างกันตาม role จริง (ดู
  // SkillWorkspaceService.canView/canManageEvidence): manager เห็นเฉพาะทีมตน,
  // executive เห็นภาพรวมองค์กร, admin เห็นทุกคน — คนละ label ต่อ role ตามรูปแบบ
  // เดิมของระบบนี้ (ดูตัวอย่าง "ดู Skill Gap รายบุคคล" vs "ดู Skill Gap ระดับองค์กร"
  // ใน role-tier.module.ts) ไม่ใช่ string เดียวใช้ร่วมกันทุก role
  VIEW_TEAM: "ดู Skill Profile ของทีม (Skill Workspace)", // manager
  VIEW_ORG_OVERVIEW: "ดู Skill Profile ภาพรวมองค์กร (Skill Workspace)", // executive
  VIEW_ALL: "ดู Skill Profile ทุกคน (Skill Workspace)", // admin
  // skill.assess (เอกสารเดิม) — หัวหน้างานเท่านั้น
  ASSESS: "บันทึกผลประเมินทักษะ (Skill Workspace)",
  // skill.manage_rules (เอกสารเดิม) — แอดมินเท่านั้น
  MANAGE_RULES: "จัดการเกณฑ์และน้ำหนักทักษะรายแผนก (Skill Workspace)",
} as const;
