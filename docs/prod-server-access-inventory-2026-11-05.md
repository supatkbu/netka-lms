# ทะเบียนเครื่อง Production และที่เก็บข้อมูลเข้าถึง

วันที่: 2026-11-05 · ที่มา: `~/.ssh/config`, `docs/SECRETS_OPERATING_STANDARD.md`, `swarm-stack.yml`, memory pd-hub-prod

> เอกสารนี้ไม่มีค่ารหัสผ่านหรือ private key ระบุเฉพาะ "ที่เก็บ" ตามมาตรฐาน SECRETS_OPERATING_STANDARD ห้าม copy secret ผ่าน chat/email/source control
> สถานะ: ยังไม่ได้ SSH เข้าเครื่องเพื่อตรวจ ข้อมูลมาจาก config และเอกสารเท่านั้น

## 1. รายการเครื่อง

| Alias | IP | User | SSH port | หน้าที่ | วิธีเข้า |
|---|---|---|---|---|---|
| nks-lms-proxy | 10.1.1.180 | netka | 22 | swarm manager, Keycloak, health monitor | SSH key |
| nks-lms-app | 10.1.1.181 | netka | 22 | worker: backend, frontend, Moodle | SSH key + ProxyJump nks-lms-proxy |
| nks-lms-data | 10.1.1.182 | netka | 22 | worker: MinIO, Keycloak/Moodle/reporting DB | SSH key + ProxyJump nks-lms-proxy |
| nks-lms-ops | 10.1.1.183 | netka | 22 | worker: LINE notifier, PDPA retention, agent-universe | SSH key + ProxyJump nks-lms-proxy |
| nks-lms-staging | 10.1.1.184 | netka | 22 | swarm manager แยก: stack เต็มชุดสำหรับ staging | SSH key + ProxyJump nks-lms-proxy |
| pd-hub-prod | 10.1.1.159 | pdadmin | 22 | PD Delivery Hub, เว็บ port 8440 | SSH key |

ทุกเครื่องเข้าด้วย key ไม่ใช้รหัสผ่านตอน SSH `pdadmin` มี sudo NOPASSWD และอยู่ในกลุ่ม docker

PD Hub: firewall (iptables chain PD-HUB) อนุญาตเฉพาะ 10.1.1.0/24 และ 10.1.12.0/24 แอปไม่มี login

## 2. ที่เก็บ SSH key (เครื่อง Supat)

โฟลเดอร์ `C:\Users\supat\.ssh\`

| ใช้กับ | ไฟล์ |
|---|---|
| nks-lms-proxy / app / data / ops / staging | `nks-lms-proxy_ed25519` และ/หรือ `netka_lms_mgmt_ed25519` (ตรวจ `IdentityFile` ใน `~/.ssh/config`) |
| pd-hub-prod | `pd_hub_prod_ed25519` |
| NDPP วิริยะ | `ndpp_viriyah_ed25519` |

ตรวจแล้ว (2026-11-05): key ทั้ง 4 ไฟล์ **ไม่มี passphrase** ใครได้ไฟล์ key ไปเข้าเครื่องได้ทันที การป้องกันอยู่ที่สิทธิ์ของไฟล์ใน `C:\Users\supat\.ssh\` เท่านั้น ไม่พบเอกสารที่ระบุ password manager

## 3. ที่เก็บรหัสผ่านบริการ (Keycloak, DB, MinIO ฯลฯ)

| ระบบ | ที่เก็บ | หมายเหตุ |
|---|---|---|
| Keycloak (proxy 180) | `/home/netka/proxy-node/keycloak/keycloak.env` และ `keycloak-admin.env` บนเครื่อง 10.1.1.180 | อ้างใน `swarm-stack.yml` บรรทัด 44, 66-67 |
| Backend, Frontend | `.secrets/backend.env`, `.secrets/frontend.env` | ใน repo แต่ถูก gitignore |
| Moodle DB | `.secrets/moodle-db.env` | |
| Reporting DB / vector DB | `.secrets/reporting-db.env`, `.secrets/vector-db.env` | |
| MinIO | `.secrets/minio.env` | |
| Test accounts | ผู้ดูแล QA | หมุนทุก 30 วัน |
| `.env.example` | ตัวอย่างชื่อตัวแปรเท่านั้น ไม่ใช่ค่าจริง | |

ชื่อตัวแปรที่ใช้เมื่อ `docker stack deploy`/compose อ่านจากไฟล์เหล่านี้ ห้ามแก้ไฟล์ `.env*`/`.secrets` โดยตรงนอกขั้นตอน cutover

## 4. Owner และรอบ rotate (ตาม SECRETS_OPERATING_STANDARD)

| กลุ่ม | Owner | รอบสูงสุด |
|---|---|---:|
| DB (Reporting/vector/Keycloak/Moodle) | DBA/Infrastructure | 180 วัน |
| Keycloak admin/client secret | IAM/System Owner | 90 วัน |
| NextAuth secret | System Owner | 180 วัน |
| MinIO keys | Infrastructure | 180 วัน |
| LINE token/secret | Notification owner | 90 วัน |
| Test accounts | QA owner | 30 วัน |

## 5. ผลตรวจ firewall และการเข้าถึงพอร์ต (2026-11-05)

- ufw เปิดแบบ INPUT DROP ทุกเครื่อง; 180 เปิด 80/443 ทุกที่, 183 และ 184 เปิด 80/443 ทุกที่; SSH ของ 181-183 จาก 10.1.1.180 และ 10.1.11.0/24 เท่านั้น
- 182 เปิด 5432, 3306, 9000 เฉพาะ 10.1.1.0/24
- Nginx บน 180: `/` → 181:3000 (frontend), `/netka-content/` → 182:9000 (MinIO), Keycloak ที่ 127.0.0.1:8081
- DOCKER-USER ว่างทุกเครื่อง: พอร์ตที่ swarm publish (3000, 8080, 8081, 9000-9001) ข้ามกฎ ufw
- ทดสอบจากเครื่อง Supat: 181:3000 และ 181:8080 เข้าได้ทั้งที่ ufw ไม่มีกฎอนุญาต; 182:5432/3306 เข้าไม่ได้ ผลนี้ไม่พิสูจน์ว่าวงเครือข่ายอื่นเข้าไม่ได้
- ข้อเสนอ: กฎ DOCKER-USER อนุญาต 3000 จาก 10.1.1.180 เท่านั้น เริ่มจากโหมด LOG ก่อนเพื่อดูว่ามีใครเรียกพอร์ตตรงบ้าง

## 6. สิ่งที่ยังต้องยืนยัน

- Port ที่เปิด: 22, 53, 3000, 8080, 8081, 9000/9001, 9100 ทุกเครื่อง และ 80/443 ที่ 180, 183, 184 (ยังไม่ได้ตรวจ firewall)
- SSH key ไม่มี passphrase: สคริปต์ `ops/scripts/set-ssh-key-passphrase.ps1` เตรียมไว้แล้ว ต้องรันเองใน PowerShell แบบ admin (key ที่มี passphrase ใช้กับ ssh แบบไม่โต้ตอบไม่ได้ถ้า ssh-agent ไม่ถือ key)
- ก่อนแตะ production ให้ทำตาม skill supat-prod-change-safety (ถามก่อน, backup, ทดสอบ restore)
