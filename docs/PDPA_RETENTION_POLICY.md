# Netka Academy — PDPA Retention Baseline

สถานะ: technical baseline; ค่าเริ่มต้นของ scheduler คือ `dry-run` จนกว่า Legal/DPO/HR จะอนุมัติ

| ชุดข้อมูล | ระยะเวลา baseline | การทำลายอัตโนมัติ |
|---|---:|---|
| Notification | 180 วัน | ได้ หลังอนุมัติ |
| PII access / impersonation audit | 365 วัน | ได้ หลังอนุมัติ |
| Organization audit | 730 วัน | ได้ หลังอนุมัติ |
| DSR audit และคำขอที่ปิดแล้ว | 1,095 วัน | ได้ หลังอนุมัติ |
| Privacy Notice acknowledgement | ตลอดอายุการใช้งาน + ระยะข้อพิพาท | ไม่ลบอัตโนมัติ |
| Enrollment, progress, score, certificate | ตาม HR/training/legal requirement | ไม่ลบอัตโนมัติ |
| Backup | ตาม backup policy แยกต่างหาก | ใช้ backup lifecycle |

ทุกครั้งที่ scheduler ทำงานจะสร้างหลักฐานใน `pdpa_retention_runs` แม้อยู่ใน dry-run การเปลี่ยน `PDPA_PURGE_MODE=apply` ต้องมี change ticket, backup ที่ตรวจสอบได้ และการอนุมัติ Legal/DPO/HR

Owner: System Owner (execution), DPO/Legal (legal approval), HR/L&D (training-record requirement), IT Security (audit requirement)
