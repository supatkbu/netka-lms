# PDPA Minimum Operating Pack — Netka Academy

สถานะ: technical operating baseline พร้อมใช้งาน; จุดที่ต้องใช้อำนาจองค์กรรวมไว้ใน `PDPA_APPROVAL_RECORD.md` และต้องลงนามก่อนประกาศเป็นนโยบาย

## 1. Lawful-basis register

| กิจกรรม | ข้อมูล | วัตถุประสงค์ | ฐานที่เสนอ | เจ้าของงาน |
|---|---|---|---|---|
| บัญชีและ SSO | ชื่อ อีเมล แผนก ตำแหน่ง บทบาท | ยืนยันตัวตนและกำหนดสิทธิ์ | จำเป็นต่อสัญญา / ประโยชน์โดยชอบ / หน้าที่ตามกฎหมาย (Legal เลือกต่อกรณี) | HR + IT |
| การเรียนและการสอบ | enrollment, progress, score, attempt | จัดอบรมและประเมินผล | จำเป็นต่อสัญญา / ประโยชน์โดยชอบ / หน้าที่ตามกฎหมาย (Legal เลือกต่อหลักสูตร) | HR/L&D |
| ใบประกาศ | ชื่อ หลักสูตร ผลสอบ วันที่ | รับรองผลการอบรม | สัญญา/ประโยชน์โดยชอบ | HR/L&D |
| Security/Audit log | user, IP/route, เวลา, action | ป้องกันและตรวจสอบเหตุ | ประโยชน์โดยชอบ/หน้าที่กฎหมาย | IT Security |
| การแจ้งเตือนเสริมภายนอก | identifier และข้อความที่จำเป็น | ส่งการแจ้งเตือนผ่านช่องทางเสริม | ให้ Legal ยืนยันเป็นรายช่องทาง | System owner |

หลักสำคัญ: การกด “รับทราบ Privacy Notice” ในระบบเป็น acknowledgement ไม่ใช่ consent แบบเหมารวม หากกิจกรรมใดอาศัย consent จริง ต้องระบุวัตถุประสงค์เฉพาะ ถอนง่าย และไม่ผูกกับการใช้ระบบที่จำเป็น

## 2. Processor and DPA register

| ระบบ/ผู้ให้บริการ | บทบาทที่ต้องยืนยัน | ข้อมูลที่เกี่ยวข้อง | การส่งออกนอกองค์กร/ประเทศ | DPA/สัญญา | Owner |
|---|---|---|---|---|---|
| Microsoft Entra ID / Microsoft 365 (แผนเชื่อมต่อ) | Processor/Sub-processor | identity, email, SSO claims | ยังไม่ใช่ identity source ของ local stack; ตรวจ tenant/region ก่อนเปิด | รอ Procurement/Legal | IT |
| LINE Messaging API | Processor/Third party | recipient/token และข้อความแจ้งเตือนขั้นต่ำ | เปิดใช้ notifier; ห้ามส่งคะแนน/PII เกินจำเป็น | รอ Procurement/Legal ตรวจเงื่อนไข | IT |
| ผู้ให้บริการเครื่อง/ศูนย์ข้อมูล Production | Processor | ข้อมูล LMS ทั้งระบบ | ระบุตามสถานที่จริง | รอตรวจ | Infrastructure |
| Keycloak, PostgreSQL, MinIO แบบ self-hosted | ระบบภายใน | identity/course/progress/content | ไม่มีผู้ประมวลผลภายนอกหาก self-hosted ทั้งหมด | N/A; ตรวจผู้ดูแลเครื่อง | IT |

ก่อน Go-Live ต้องกรอกชื่อคู่สัญญาจริง ประเทศจัดเก็บ ระยะเวลาเก็บ มาตรการ security การแจ้ง breach การคืน/ลบข้อมูล และสถานะลงนาม DPA

## 3. Data-breach response plan

1. ผู้พบเหตุหยุดการเผยแพร่เพิ่มเติมโดยไม่ทำลายหลักฐาน และแจ้ง Incident Commander/DPO ทันที
2. เปิด incident ticket ระบุเวลา ระบบ บัญชี/ข้อมูลที่อาจกระทบ ผู้พบเหตุ และช่องทางตรวจพบ
3. IT Security จำกัดวง: revoke token/credential, isolate host หรือปิด endpoint เฉพาะจุด พร้อมเก็บ log และ hash หลักฐาน
4. DPO ประเมินประเภทข้อมูล จำนวนเจ้าของข้อมูล ผลกระทบ โอกาสเกิดซ้ำ และความเสี่ยงต่อสิทธิและเสรีภาพ
5. Legal/DPO ประเมินและแจ้งสำนักงานภายใน 72 ชั่วโมงเมื่อเข้าเกณฑ์ตามกฎหมาย; หากมีความเสี่ยงสูงให้พิจารณาแจ้งเจ้าของข้อมูลโดยไม่ชักช้า และบันทึกเหตุผล/หลักฐานแม้ตัดสินว่าไม่ต้องแจ้ง
6. สื่อสารจากผู้ได้รับมอบหมายเท่านั้น ระบุสิ่งที่เกิด ข้อมูลที่กระทบ มาตรการแล้วเสร็จ ความเสี่ยง และสิ่งที่เจ้าของข้อมูลควรทำ
7. กู้คืนจากแหล่งที่ตรวจสอบแล้ว เฝ้าระวังซ้ำ และปิดเหตุเมื่อ owner ทุกฝ่ายยืนยัน
8. ทำ post-incident review ภายใน 5 วันทำการ: root cause, timeline, corrective action, owner, due date และหลักฐานการปิด

ข้อมูลขั้นต่ำในแบบฟอร์มเหตุ: incident ID, discovered/started/contained time, systems, data categories, subject count, countries, severity, evidence locations, decisions, notifications, corrective actions

## 4. Least-privilege review

- Employee: อ่าน/แก้เฉพาะข้อมูลและผลการเรียนของตน
- Manager: เห็นเฉพาะทีมใน effective reporting scope; เรียนในบทบาท employee ของตนได้
- Executive: เห็น aggregate ตามสิทธิ์ ไม่เปิด PII รายบุคคลโดยค่าเริ่มต้น
- Admin: งานดูแลระบบเท่านั้น; การดูแทน/ดู PII/แก้คะแนนต้องลง audit log
- Service accounts: ไม่มี interactive login, ใช้ secret แยก, สิทธิ์ขั้นต่ำ, มี owner และวัน rotate

หลักฐานปิดงาน: ทดสอบ positive/negative ทุกบทบาท, export permission matrix, ตรวจ PII access logs, ตรวจ admin impersonation logs และลงนามโดย System Owner + DPO/Legal

## 5. Retention and disposal

ใช้ baseline และ scheduler ใน `PDPA_RETENTION_POLICY.md`; ค่าเริ่มต้น `dry-run` และทุก run บันทึกใน `pdpa_retention_runs` ห้ามเปิด `apply` จนกว่า Legal/DPO/HR อนุมัติและมี backup/change ticket
## 6. ช่องที่ต้องกรอกก่อนประกาศใช้

- ชื่อ Data Controller ตามกฎหมาย: `[LEGAL TO COMPLETE]`
- DPO/ผู้ประสานงานและอีเมล/โทรศัพท์: `[LEGAL TO COMPLETE]`
- Incident Commander และช่องทางฉุกเฉิน: `[OWNER TO COMPLETE]`
- ระยะเวลาเก็บข้อมูลแต่ละชุด: `[LEGAL + HR TO APPROVE]`
- รายชื่อ processor/ประเทศ/DPA ฉบับจริง: `[PROCUREMENT + LEGAL TO COMPLETE]`
