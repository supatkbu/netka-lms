# Netka LMS Secrets Operating Standard

สถานะ local Docker Desktop: real credentials อยู่ใน `.secrets/`, ถูก gitignore, ผ่าน `scripts/validate-secrets.ps1` และไม่พบ placeholder/default ที่ต้องห้าม

| กลุ่ม | Owner | Consumer | รอบ rotate สูงสุด |
|---|---|---|---:|
| Reporting/vector/Keycloak/Moodle DB | DBA/Infrastructure | DB + backend/notifier | 180 วัน |
| Keycloak admin/client secret | IAM/System Owner | Keycloak/backend/frontend | 90 วัน |
| NextAuth secret | System Owner | frontend | 180 วัน |
| MinIO access/root keys | Infrastructure | MinIO/backend | 180 วัน |
| LINE token/secret | Notification owner | notifier/backend | 90 วัน |
| Test-account credentials | QA owner | smoke tests | 30 วันหรือเมื่อจบรอบทดสอบ |

ขั้นตอน production cutover:

1. สร้าง secret ใหม่ใน secret manager ของเครื่อง/แพลตฟอร์มจริง ห้าม copy `.secrets` ผ่าน chat/email/source control
2. ให้ service account อ่านเฉพาะ secret ของตน และห้าม interactive login
3. deploy consumer และตรวจ healthcheck ก่อน revoke ค่าเก่า
4. rotate/revoke ค่าเก่า บันทึก owner, ticket, เวลา และผลตรวจ
5. รัน `scripts/validate-secrets.ps1 -HardenAcl` บน Windows host และตรวจว่า backup ไม่รวม plaintext secret

ข้อจำกัด: Docker Compose local ใช้ `env_file` เพื่อ compatibility; การย้ายเข้า secret manager จริงขึ้นกับ production platform จึงต้องทำใน cutover โดยไม่ฝังค่า provider-specific ลงใน source ตอนนี้
