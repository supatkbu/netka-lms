# แผนเตรียมความพร้อมสู่ High Availability (HA Readiness Plan)

**วันที่จัดทำ:** 2026-08-17
**ผู้จัดทำ:** Claude Code (lms-ops-admin)
**สถานะ:** เอกสารวางแผนล้วนๆ — **ยังไม่ลงมือทำ HA จริง** ตามคำสั่งชัดเจนของเจ้าของระบบ:
> "เตรียมการทำ HA ไว้ แล้วพอย้ายขึ้นเครื่องจริงจะใช้ให้ทำ"

ตอนนี้มีเครื่องเดียว (`NKS-NB-080`, Windows 11) ไม่มีเครื่อง/VM ที่สองให้ใช้จริง เอกสารนี้จึงเป็นแผน
+ การเตรียมพร้อมที่ทำได้โดยไม่แตะ production risk เท่านั้น ไม่ใช่การ provision infra ปลอม

**คู่กับเอกสาร:** `SYSTEM_HARDENING_PLAN.md` ข้อ 2 (backup/restore — ทำไปมากแล้ว, อ้างอิงในนี้)
และ `SYSTEM_STATUS_REPORT.md` — เอกสารนี้แก้คนละมุม คือ **ความทนทานต่อการที่ตัวเครื่องทั้งเครื่องล่ม**
ไม่ใช่ทนทานต่อ container ตัวใดตัวหนึ่ง crash (อันนั้น `restart: unless-stopped` จัดการอยู่แล้ว)

---

## สถานะปัจจุบัน (Current state)

### สถาปัตยกรรมจริง ณ วันนี้
ระบบทั้งหมดรันบนเครื่อง Windows เครื่องเดียว (`NKS-NB-080`) ผ่าน Docker Desktop:
- **Intel Core i5-10210U**, 4 cores / 8 logical processors
- **RAM รวมเครื่อง ~40GB** (WMI report: 42,702,266,368 bytes) — แต่ Docker Desktop's WSL2 VM
  จำกัดตัวเองไว้ที่ **19.42GiB** (คือ limit ที่เห็นใน `docker stats`, ไม่ใช่ RAM ทั้งเครื่อง)
- **D: drive**: 200GB รวม, เหลือว่าง ~186GB ณ วันนี้ (มีพื้นที่เผื่อพอสมควร)

**ไม่ใช่ compose project เดียว** — สำคัญสำหรับแผน HA เพราะแต่ละ project ต้อง treat แยกกัน:
1. `D:\LMS\lms-project\docker-compose.yml` — stack หลัก (moodle, moodle-db, backend, frontend,
   reporting-db, vector-db, minio, redis, keycloak, keycloak-db) — 10 จาก 12 container
2. `D:\LMS\lms-line-notifier\docker-compose.yml` — attach เข้า `netka-network` เดิม (external),
   อ่าน moodle-db โดยตรง
3. `D:\codex\agent-universe-app\compose.yml` — โปรเจกต์แยกอีกอัน (นอก `D:\LMS` ทั้งหมด),
   container ชื่อ `netka-agent-universe`, mount `D:\LMS\.claude` เข้าไปอ่าน
4. `D:\LMS\monitoring\docker-compose.yml` — Prometheus/Grafana/Loki (ไม่ใช่ 1 ใน 12 container
   ที่นับ แต่ต้องรอด้วยถ้าจะย้ายเครื่อง เพราะ scrape เป้าหมายจาก network เดียวกัน)

ทั้ง 4 โปรเจกต์แชร์ Docker network เดียวกัน (`netka-network`, external bridge) — การย้ายขึ้นเครื่องจริง
หรือทำ multi-node ต้องคิดเผื่อทั้ง 4 ไฟล์ ไม่ใช่แค่ไฟล์หลัก

### สิ่งที่ป้องกันอยู่วันนี้ (protection ที่มีจริง)
- `restart: unless-stopped` ทุก container — ป้องกัน container crash/host reboot เท่านั้น
  **ไม่ใช่** HA ข้ามเครื่อง ถ้าเครื่อง `NKS-NB-080` เสีย/ไฟดับถาวร ระบบทั้งหมดหยุดพร้อมกัน
- Backup pipeline (ยืนยันสถานะจริงวันนี้):
  - `scripts\backup-daily.ps1` — dump 4 ฐานข้อมูล (moodle/reporting/vector/keycloak) +
    `minio-data.tar.gz` ลง `D:\LMS\backups\<date>\` ทุกคืน (เมื่อรัน) — **แก้ bug UTF-16LE
    encoding แล้วเมื่อ 2026-08-17**, ก่อนหน้านั้น (2026-08-05, 2026-08-14) backup restore ไม่ได้จริง
  - `scripts\backup-mirror-offhost.ps1` — คัดลอกไปนอกเครื่องที่ `Z:\LMS-System-Backups\<date>\`
    (network share `\\10.1.1.71\File Share\Netka2`), retention 60 วัน, verified SHA256 match
  - **Restore ทดสอบจริงสำเร็จแล้ว 2026-08-17** (`docs\restore-runbook.md`) — restore
    `reporting.sql` เข้า throwaway container แยกจาก production, row count ตรงกับ live DB ทุกตาราง
    ที่เช็ค (`content_files`=108, `enrollments`=9, `question_bank_items`=1136,
    `impersonation_audit_logs`=57) — **นี่คือหลักฐานชิ้นแรกที่ backup ใช้ restore ได้จริง** ไม่ใช่แค่
    "ไฟล์มีอยู่"
  - **⚠️ ยืนยันซ้ำอีกครั้ง (2026-08-17, ครั้งนี้พร้อมหลักฐานรันจริงไม่ใช่แค่ query)**: scheduled
    task ชื่อ "Backup"/"NetkaAcademy-DailyBackup" **ไม่ปรากฏ** ใน `schtasks /query` ที่ระดับ root
    ของเครื่องนี้ (มีแค่ task ของ Windows เอง — ไม่เกี่ยวกับ LMS เลย) — ก่อนสรุป ได้ตรวจสอบสิทธิ์
    session นี้แบบชัดเจนด้วย
    `([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)`
    → **`False`** จากนั้นลองรัน `scripts\register-backup-task.ps1` จริง (ไม่ใช่แค่เดา) ได้ error
    ตรงตามที่ script คอมเมนต์ไว้ล่วงหน้า:
    ```
    Register-ScheduledTask : Access is denied.
    FullyQualifiedErrorId : HRESULT 0x80070005,Register-ScheduledTask
    ```
    ยืนยันแล้วว่าไม่มี task ค้างครึ่งๆ กลางๆ จากการลองครั้งนี้ (`schtasks /query /tn
    "NetkaAcademy-DailyBackup"` → "ระบบไม่พบไฟล์ที่ระบุ") — **session นี้ (Claude Code, non-admin
    token) ลงทะเบียน task ไม่ได้จริง ต้องให้บัญชี Administrator ของเครื่องนี้รันคำสั่งนี้เอง**:
    ```powershell
    cd D:\LMS\lms-project
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\register-backup-task.ps1
    ```
    รันจาก PowerShell ที่เปิดแบบ "Run as Administrator" แล้วยืนยันด้วย
    `Get-ScheduledTask -TaskName NetkaAcademy-DailyBackup` หรือ `schtasks /query /tn
    "NetkaAcademy-DailyBackup" /v /fo LIST` ว่า State = Ready จริง (อย่าเชื่อแค่ "ไม่มี error" —
    ต้อง query ซ้ำเห็น task จริงในผลลัพธ์ ตาม pattern เดียวกับที่เคยเจอ backup encoding bug ที่
    "ดูเหมือนสำเร็จ" แต่จริงๆ ใช้ไม่ได้) ระหว่างนี้ backup ยังต้องรันมือทุกคืน

### RTO/RPO ประมาณการจริง (ไม่ใช่เป้าหมาย ไม่ใช่ SLA — คือสภาพจริงถ้าเกิดเหตุวันนี้)
- **RPO (data loss window): สูงสุด ~24 ชั่วโมง** — backup รันทุกคืน (เมื่อรันมือ เพราะ scheduled
  task ยังไม่ทำงานอัตโนมัติจริง) ถ้าเครื่องพังกลางวัน ข้อมูลของวันนั้นทั้งวันหาย
- **RTO (recovery time): หลายชั่วโมงเป็นอย่างน้อย** — ต้องมีเครื่องสำรอง (ไม่มีอยู่ตอนนี้) +
  ติดตั้ง Docker Desktop + clone repo + `docker compose up -d --build` (build image เองใช้เวลา,
  โดยเฉพาะ Moodle) + restore 4 ฐานข้อมูล + MinIO data ด้วยมือตาม `docs\restore-runbook.md`
  (ขั้นตอนที่ verified แล้วสำหรับ reporting-db เท่านั้น — อีก 3 DB "แนวทางเดียวกัน" แต่ยังไม่เคย
  ลองจริง) — ประเมินหยาบๆ **4-8 ชั่วโมง** ถ้าทุกอย่างราบรื่นและมีคนที่รู้ระบบทำเอง, นานกว่านั้นถ้าติดปัญหา
  ที่ไม่เคยเจอมาก่อน (เช่น restore keycloak/moodle-db/minio ที่ยังไม่เคย drill จริง)
- **จุดเสี่ยงเดียว (single point of failure) ที่ชัดที่สุด**: ตัวเครื่อง `NKS-NB-080` เอง — ไม่มี
  redundancy ระดับ hardware ใดๆ เลย (ไม่มี RAID, ไม่มี UPS ที่ทราบ, ไม่มีเครื่องสำรอง)

---

## เป้าหมายสถาปัตยกรรมเมื่อมีเครื่องที่สอง (Target architecture)

หมายเหตุ: นี่คือ**ตัวเลือกพร้อม tradeoff** ไม่ใช่ shopping list ที่ตัดสินใจแทน — ไม่รู้งบประมาณ/
hardware ที่จะได้จริง เลือกระดับความซับซ้อนตามนั้นตอนถึงเวลา

### 1. PostgreSQL (`reporting-db`, `vector-db`, `keycloak-db` — 3 instance แยกกัน)
- **ตัวเลือก A (ง่ายสุด, downtime สั้นตอน failover)**: Streaming replication แบบ physical
  (primary + 1 standby, `hot_standby` + WAL streaming) ไปเครื่องที่สอง — Postgres รองรับ built-in
  ไม่ต้องเพิ่ม tool ภายนอก แต่ failover ต้อง promote standby เอง (manual) เว้นแต่จะเพิ่ม
  Patroni/repmgr สำหรับ automatic failover (เพิ่ม operational complexity)
- **ตัวเลือก B**: Managed Postgres (เช่น RDS-equivalent ถ้าจะไป cloud) — ตัดปัญหา replication
  เองทิ้งไปเลย แต่ต้องมี network path ออกนอก LAN และมีค่าใช้จ่ายรายเดือน ขัดกับที่ระบบนี้ตั้งใจ
  รันแบบ on-prem ตอนนี้
- 3 instance นี้มีข้อมูลคนละชุด คนละ criticality — `reporting-db` (ข้อมูล enrollment/certificate)
  วิกฤตสุด, `keycloak-db` (auth) วิกฤตรองลงมา (แต่ login พังทั้งระบบถ้าล่ม), `vector-db` (RAG)
  กระทบเฉพาะ AI assistant feature — **ทำ replication เรียงตามนี้ก่อนถ้าไม่มีเวลาทำพร้อมกันหมด**

### 2. `moodle-db` (MariaDB)
- เทียบเท่ากับ Postgres: MariaDB รองรับ **Galera Cluster** (multi-master, sync replication)
  หรือ **primary/replica แบบ async** (ง่ายกว่า, เพียงพอถ้ายอมรับ RPO เป็นวินาที-นาที)
- Moodle เองมีเอกสารทางการเรื่อง HA (moodledocs "High availability") — แนะนำแยก moodledata
  (ไฟล์ที่ไม่ใช่ DB) ไปเก็บบน shared storage (NFS/SMB) ที่ทุก Moodle node เข้าถึงได้ ถ้าจะรัน
  Moodle เกิน 1 instance — ไม่ใช่แค่ scale DB ฝั่งเดียว

### 3. MinIO
- **ตรวจสอบแล้ว**: `command: server /data --console-address ":9001"` — นี่คือ **standalone
  single-node mode**, ไม่ใช่ distributed/erasure-coded (distributed mode ต้อง list หลาย
  endpoint ในคำสั่ง `server`, เช่น `server http://minio{1...4}/data{1...2}`) ตอนนี้ถ้า disk
  ที่ volume `minio_data` เสีย ข้อมูลหายทั้งหมด (พึ่ง backup nightly `minio-data.tar.gz` เท่านั้น
  — **ยังไม่เคย restore-test** ตาม `docs\restore-runbook.md` หมายเหตุท้ายไฟล์)
- เมื่อมีเครื่องที่สอง: อัพเกรดเป็น **distributed mode** (ต้องมี MinIO node ≥4 สำหรับ erasure
  coding เต็มรูปแบบ ปกติแนะนำเลขคู่, 2 node ทำได้แค่ mirror ไม่ใช่ erasure coding เต็มที่) หรือ
  ใช้ **MinIO bucket replication** (async, ง่ายกว่า, เหมาะกับ 2-node ที่ไม่ต้องการ strict consistency)

### 4. Redis
- **✅ แก้แล้ว (2026-08-17)**: เพิ่ม named volume (`redis_data:/data`) และเปิด AOF persistence
  (`command: redis-server --appendonly yes --appendfsync everysec`) ใน `docker-compose.yml`
- **สิ่งที่ตรวจพบระหว่างแก้ (สำคัญกว่าที่คิดไว้เดิม)**: grep ทั้ง `backend/src` และ
  `backend/package.json` แล้ว **ไม่พบโค้ดที่ใช้ Redis จริงเลย** — ไม่มี `ioredis`/`redis` client
  library เป็น dependency, ไม่มีการอ้าง `REDIS_URL` ที่ไหนเลย, และ `redis-cli DBSIZE` หลัง
  container รันมา 3 วันติดต่อกัน = **0 keys** คอมเมนต์ `# redis (notification/escalation queue)`
  ที่ `docker-compose.yml` บรรทัด backend's depends_on เป็นการตั้งใจไว้ล่วงหน้าสำหรับ feature ที่
  ยังไม่ได้ implement จริง — escalation/discussion/team logic ปัจจุบันอ่าน/เขียน `reporting-db`
  (Postgres) ตรงๆ ไม่ผ่าน Redis เลย เพิ่ม persistence ให้แล้วอยู่ดีเพราะไม่มีต้นทุน/ความเสี่ยงอะไร
  (ไม่มีโค้ดพึ่งพา ephemeral behavior ของ Redis อยู่ ณ วันนี้) และกันไว้สำหรับตอนที่ฟีเจอร์นั้นถูก
  implement จริงในอนาคต
- **Verified จริง (ไม่ใช่แค่ "ควรทำงาน")**: `docker exec netka-redis redis-cli SET ha-verify-key
  "recreate-test-<timestamp>"` → `docker compose rm -f -s redis` (ลบ container ทิ้งจริง ไม่ใช่แค่
  restart) → `docker compose up -d redis` (สร้าง container ใหม่) → `redis-cli GET ha-verify-key`
  คืนค่าเดิมกลับมา, `DBSIZE` = 1 — พิสูจน์ว่ารอดจากสถานการณ์เดียวกับที่เคยทำให้ data หาย
  (container recreate จาก image update/`docker compose down`/crash recovery) ลบ key ทดสอบออกแล้ว
  หลังยืนยันเสร็จ full stack (`docker compose ps`) ทุก container ยัง healthy หลังแก้ ไม่มีตัวไหนพัง
- ตัวเลือก HA (เมื่อมีเครื่องที่สอง, ยังไม่ทำตอนนี้): **Redis Sentinel** (primary + replica +
  sentinel process คอย promote อัตโนมัติ) หรือ **Redis Cluster** (sharding + replication, overkill
  ถ้า dataset เล็ก) — เลือก Sentinel ก่อนเพราะ setup ง่ายกว่ามากสำหรับ 2-node (แต่ตอนนี้ priority
  ต่ำกว่าที่คิดไว้เดิมมาก เพราะยังไม่มี state จริงให้ต้อง HA เลย)

### 5. Keycloak
- Keycloak รองรับ clustering ผ่าน Infinispan (built-in embedded cache) แบบ JGroups discovery
  — ต้องมี **shared database** อยู่แล้ว (มี `keycloak-db` แยกอยู่แล้ว เป็นข้อดี) บวก
  cache config (`cache-stack=kubernetes` หรือ `jdbc-ping` สำหรับ non-k8s เช่นที่นี่) — ปัจจุบัน
  `command: start` (production mode) ซึ่งถูกทางแล้ว แต่ยังไม่มี multi-node cache config
- ข้อควรระวัง: `KC_HOSTNAME` ตอนนี้ hardcode เป็น `http://localhost:8081` (ดูหัวข้อ "เตรียมได้เลยตอนนี้"
  ด้านล่าง) — ต้องแก้เป็น hostname ที่ทั้งสองเครื่อง/load balancer เข้าถึงได้ก่อนจะ cluster ได้จริง

### 6. Frontend (Next.js) + Backend (NestJS)
- **ง่ายสุดในการ scale แนวนอน** เพราะ stateless เป็นส่วนใหญ่แล้ว (session ผ่าน NextAuth/Keycloak
  token ไม่ได้เก็บ state ฝั่ง server เอง) — เพิ่ม instance ที่สองแล้วตั้ง reverse proxy/load
  balancer (nginx, Traefik, หรือ HAProxy) ด้านหน้าได้เลยเมื่อมีเครื่องที่สอง
- ต้องเช็คก่อน: build args ปัจจุบัน hardcode `NEXT_PUBLIC_API_URL: http://backend:4000` และ
  `NEXT_PUBLIC_KEYCLOAK_ISSUER: http://localhost:8081/...` เข้าไปใน client bundle ตอน
  `next build` (ดู comment ในไฟล์บรรทัด 168-180) — ค่าพวกนี้ผูกกับ topology เครื่องเดียวตอนนี้
  ต้องคิดใหม่เป็น env ที่ inject ได้ตอน deploy แทนที่จะ bake เข้า image ตอน build ถ้าจะรันหลาย
  node/หลัง load balancer

### 7. Reverse proxy / Load balancer
- ตอนนี้ไม่มีเลย — ทุก service expose ตรงผ่าน `127.0.0.1:<port>` (ล็อกไว้เฉพาะเครื่องตาม
  การ revert ZeroTier เมื่อ 2026-08-14) เมื่อมี 2 เครื่องต้องมีชั้นนี้อยู่หน้า frontend+backend
  อย่างน้อย (nginx/Traefik/HAProxy) ทำ health-check based routing ไปยัง node ที่ healthy

---

## เตรียมได้เลยตอนนี้ บนเครื่องเดียว ไม่ต้องรอเครื่องที่สอง (ความเสี่ยงต่ำ)

เรียงตามคุณค่า/effort:

1. **[สูงสุด] ยืนยัน backup/restore ให้ใช้งานได้จริงต่อเนื่อง ไม่ใช่แค่ครั้งเดียว**
   - Restore drill ทำสำเร็จแล้ว 1 ครั้ง (2026-08-17, เฉพาะ `reporting-db`) — **ยังไม่ได้ทำกับอีก
     3 DB** (`moodle.sql`, `vector.sql`, `keycloak.sql`) และ **`minio-data.tar.gz` ยังไม่เคย
     restore-test เลย** ตามที่ `docs\restore-runbook.md` ระบุไว้ท้ายไฟล์ — ควรทำให้ครบทั้ง 5
     ก่อนเชื่อว่า "backup ใช้ได้จริงทุกส่วน"
   - Scheduled task "Backup" **ยังไม่ได้ลงทะเบียนจริง — ยืนยันซ้ำอีกครั้ง 2026-08-17 พร้อมหลักฐาน
     รันจริง** (session นี้ไม่มีสิทธิ์ Administrator ยืนยันด้วย `IsInRole(Administrator)` = `False`,
     ลองรัน `scripts\register-backup-task.ps1` จริงได้ `Access is denied (HRESULT 0x80070005)`
     ตรงตามที่ script เตือนไว้ล่วงหน้า — ดูรายละเอียดที่หัวข้อ "สถานะปัจจุบัน" ด้านบน) — ต้องให้
     บัญชี Administrator รัน `scripts\register-backup-task.ps1` เอง (บล็อกอยู่ที่สิทธิ์ ไม่ใช่
     script ผิด) ระหว่างนี้ backup รายวัน**ยังต้องมีคนรันมือทุกคืน** ถ้าไม่มีคนรัน = ไม่มี backup
     ของคืนนั้นจริงๆ ไม่ใช่แค่ทฤษฎี
2. **✅ เสร็จแล้ว (2026-08-17) — เพิ่ม persistence ให้ Redis** — เพิ่ม `appendonly yes` + volume
   mount `redis_data:/data` แล้ว verified จริงว่ารอด container recreate (ดูรายละเอียด/หลักฐานที่
   หัวข้อ 4 "เป้าหมายสถาปัตยกรรม" ด้านบน) — ระหว่างตรวจพบด้วยว่า Redis ไม่มีโค้ดฝั่ง backend ใช้งาน
   จริงเลยตอนนี้ (0 keys ก่อนแก้, ไม่มี client library เป็น dependency) เพิ่ม persistence ไว้ล่วงหน้า
   เผื่ออนาคตแทนที่จะรอ
3. **บันทึก resource usage จริงต่อ container เป็น baseline** (ทำไปแล้วบางส่วนในเซสชันนี้ —
   ดู "สถานะปัจจุบัน" ด้านบน) — เก็บไว้อ้างอิงตอนเลือกสเปกเครื่องที่สอง ไม่ต้องซื้อเผื่อเกินจริง
   (ตอนนี้ทุก container รวมกันใช้ RAM << 2GB, CPU แทบ 0% ตอน idle — มีพื้นที่เผื่อการโตเยอะก่อนจะ
   ชนขีดจำกัดเครื่องปัจจุบันเสียอีก)
4. **แยก build-time config ออกจาก runtime config ใน frontend** — `NEXT_PUBLIC_API_URL` และ
   `NEXT_PUBLIC_KEYCLOAK_ISSUER` ถูก bake เข้า client bundle ตอน `next build` (ดูหัวข้อ 6 ด้านบน)
   เตรียมโครงสร้างให้ inject ผ่าน runtime env ได้ (Next.js รองรับผ่าน `publicRuntimeConfig` หรือ
   fetch config จาก endpoint ตอน hydrate) จะช่วยลดงานตอนต้องรันหลาย node จริง — ทำได้ตอนนี้โดย
   ไม่ต้องมีเครื่องที่สอง เป็นแค่ refactor โครงสร้าง code
5. **ระบุลำดับความเสี่ยงย้ายระบบ (migration risk ranking)** ให้ทีมรู้ล่วงหน้าว่าตัวไหนยากสุด:
   - **ยากสุด/เสี่ยงสุด**: Moodle + moodle-db (stateful มาก, มี moodledata ไฟล์แยกจาก DB,
     ทีม build image เอง ไม่มี vendor support ตั้งแต่ Bitnami เลิกให้ฟรี — ดู
     `SYSTEM_HARDENING_PLAN.md` ข้อ 8)
   - **รองลงมา**: MinIO (ต้อง reconfigure เป็น distributed mode ไม่ใช่แค่ copy data)
   - **ปานกลาง**: Keycloak (ต้อง shared DB + cache config แต่ตัว data มีขนาดเล็ก)
   - **ง่ายสุด**: frontend/backend (เกือบ stateless แล้ว), reporting-db/vector-db (data set
     เล็ก, standard Postgres replication เป็น pattern ที่รู้จักกันดี)
6. **ตรวจ hardcoded single-host assumption อื่นๆ** — เจอแล้ว 13 จุดที่อ้าง `localhost` ใน
   `docker-compose.yml` (ส่วนใหญ่คือ healthcheck ภายใน container เอง ซึ่งโอเค ไม่ต้องแก้ — แต่
   `KC_HOSTNAME`, `NEXT_PUBLIC_KEYCLOAK_ISSUER`, `NEXTAUTH_URL`/`KEYCLOAK_ISSUER` ใน
   `.secrets/frontend.env` คือจุดที่ผูกกับ "เครื่องเดียว ผู้ใช้เข้าจาก localhost เท่านั้น" จริงๆ
   ตามที่ comment ในไฟล์ระบุไว้แล้วว่าเคยเปิดกว้างกว่านี้ผ่าน ZeroTier แล้วถูก revert กลับ
   2026-08-14) — จุดเหล่านี้คือจุดที่ต้องแก้ก่อนจริงตอนย้ายเครื่อง ไม่ใช่ตอนนี้

---

## อย่าเพิ่งทำ (Explicit do-NOT-do-yet list)

- **อย่าตั้ง real DB replication ไปยังเครื่อง/target ที่ยังไม่มีอยู่จริง** — ไม่มีเครื่องที่สองให้ตั้ง
  ถ้าตั้ง config รอไว้เฉยๆ (เช่น `wal_level=replica` โดยไม่มี standby จริง) จะเพิ่ม operational
  complexity โดยไม่ได้ประโยชน์ และเสี่ยง config drift ที่ไม่มีใครทดสอบจริง
- **อย่าเปลี่ยน production config แบบเดา** (เช่น เปลี่ยน MinIO เป็น distributed mode ทั้งที่มี
  node เดียว, เปิด Keycloak clustering ทั้งที่ไม่มี node ที่สอง) — ใช้งานไม่ได้จริงและเสี่ยง
  ทำของที่ทำงานอยู่พังโดยไม่มีประโยชน์อะไรตอบแทน
- **อย่าเปิด network exposure เพิ่ม** (เช่น เปิด ZeroTier/LAN กลับมาอีกครั้ง) เพื่อ "เตรียม" HA —
  ขัดกับการตัดสินใจ revert เมื่อ 2026-08-14 โดยตรง ต้องรอให้เจ้าของระบบสั่งเปิดเองชัดเจนเท่านั้น
- **อย่าซื้อ/จอง hardware หรือ cloud resource ใดๆ แทนผู้ใช้** — ไม่รู้งบประมาณ/นโยบายจริง
  ส่วน "เป้าหมายสถาปัตยกรรม" ด้านบนเขียนเป็นตัวเลือกพร้อม tradeoff ไว้ให้ตัดสินใจเองตอนถึงเวลา
- **อย่าลงทะเบียน scheduled task เองด้วยการหาทางเลี่ยงสิทธิ์ Administrator** (เช่น sc.exe เขียน
  service ตรงๆ, COM API แบบ workaround) — `SYSTEM_HARDENING_PLAN.md` บันทึกไว้แล้วว่าทดสอบ
  ทุกทางแล้วและต้องใช้สิทธิ์ Administrator จริงเท่านั้น การพยายามเลี่ยงจะยิ่งเสี่ยง

---

## สรุปสำหรับ session ในอนาคตที่จะมาต่อ

เมื่อมีเครื่องที่สองจริง ให้เริ่มจาก:
1. อ่านเอกสารนี้ทั้งฉบับ + `docs\restore-runbook.md` + `SYSTEM_HARDENING_PLAN.md` ข้อ 2 ก่อน
2. ทำ restore drill ให้ครบทั้ง 5 ส่วน (4 DB + MinIO) บนเครื่องที่สองจริง แทนที่จะสมมติว่า
   "แนวทางเดียวกัน" จะได้ผลจริงทุกครั้ง
3. เริ่ม replication จากตัวที่มีความเสี่ยงน้อยสุด/ผลตอบแทนสูงสุดก่อน (reporting-db) ไม่ใช่ Moodle
   ที่ซับซ้อนสุด — พิสูจน์ pattern ให้ทำงานได้ก่อนค่อยขยายไปตัวยากกว่า
4. อัปเดตเอกสารนี้ให้ตรงกับสิ่งที่ทำจริงทุกครั้งที่ลงมือ (ตาม convention ของโปรเจกต์นี้ที่
   `SYSTEM_HARDENING_PLAN.md` ทำอยู่แล้ว — ใส่ "สถานะ (วันที่)" กำกับของที่ทำเสร็จจริง)
