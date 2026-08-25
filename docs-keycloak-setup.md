# การตั้งค่า Keycloak สำหรับ Netka Academy

> **สำคัญ:** นอกจาก `KEYCLOAK_CLIENT_SECRET` แล้ว backend ต้องมี
> `KEYCLOAK_AUDIENCE` ที่ตรงกับ access-token audience mapper จริงด้วย ค่านี้ไม่มี
> default และห้ามเดาจากชื่อ client; ให้ตั้งค่าตามขั้นตอน 2.1 และผ่าน security/QC
> review ก่อนใช้งาน production
>
> ระบบใช้ 2 URL คู่กันสำหรับ Keycloak: `http://localhost:8081` (browser ใช้ล็อกอิน) กับ `http://keycloak:8080` (Frontend/Backend คุยกันเองใน Docker network) — ตั้งไว้ให้แล้วใน .env ทั้งสองไฟล์ ไม่ต้องแก้อะไรเพิ่ม

ทำผ่าน Keycloak Admin Console: http://localhost:8081 (admin / ดูรหัสผ่านจริงใน `.secrets/keycloak-admin.env` — ไฟล์นี้ไม่ได้ commit เข้า git)

## 1. สร้าง Realm ใหม่
- มุมซ้ายบน คลิก dropdown "master" > Create Realm
- ตั้งชื่อ: `netka-academy`

## 2. สร้าง Client สำหรับ Frontend (Next.js)
Clients > Create client
- Client ID: `netka-frontend`
- Client authentication: **ON** (confidential client — เพราะ NextAuth เก็บ secret ฝั่ง server ได้)
- Authentication flow: เลือก "Standard flow" (Authorization Code) เท่านั้น
- Valid redirect URIs: `http://localhost:3000/api/auth/callback/keycloak`
- Valid post logout redirect URIs: `http://localhost:3000/*`
- Web origins: `http://localhost:3000`

หลังสร้างเสร็จ ไปแท็บ "Credentials" คัดลอก **Client Secret** ไว้ แล้วนำไปวางใน `frontend/.env.local` ช่อง `KEYCLOAK_CLIENT_SECRET` จากนั้นรัน (`restart` ใช้ env snapshot เดิม ต้อง `up -d` เพื่อ recreate container ให้อ่านค่าใหม่):
```powershell
docker compose up -d frontend
```

### 2.1 Required backend access-token audience mapper

The backend verifies both token issuer and the exact JWT `aud` claim. An access
token without the reviewed backend audience is rejected even when its signature
and realm roles are otherwise valid.

Do not infer the audience from `netka-frontend`, the realm name, or examples in
tests. The authorized Keycloak administrator/security owner must select the
backend resource audience identifier, then configure Keycloak so access tokens
issued to the frontend include that exact value:

1. In realm `netka-academy`, create or select a dedicated client scope for the
   backend API audience.
2. Add mapper **By Configuration → Audience**.
3. Set **Included Client Audience** or **Included Custom Audience** to the
   approved backend resource identifier. Do not add an unrelated frontend
   audience merely to make verification pass.
4. Enable inclusion in the **access token** and attach the client scope to the
   client that obtains access tokens for this LMS.
5. Obtain a new test token after the change and verify locally that its `aud`
   contains the exact approved identifier. Do not paste or commit the token.
6. Put that exact string in root `.env` as `KEYCLOAK_AUDIENCE=...`. The committed
   `.env.example` and `backend/.env.example` remain blank intentionally.

This mapper changes token trust boundaries and therefore requires the normal
security/human review. These instructions do not authorize applying the mapper,
restarting Keycloak, or accepting deployment risk.

Compose fails during interpolation when the value is absent or blank. A syntax-
only validation may supply a clearly non-production test value explicitly:

```powershell
$env:KEYCLOAK_AUDIENCE='compose-validation-only'
docker compose config --quiet
Remove-Item Env:KEYCLOAK_AUDIENCE
```

That command only proves Compose wiring; it does not prove the mapper exists or
that real access tokens contain the configured audience.

## 3. Map Role ให้ตรงกับ Permission Matrix
Realm roles > Create role — สร้าง 4 roles ตาม Permission Matrix ที่ออกแบบไว้:
- `employee`
- `manager`
- `executive`
- `admin`

จากนั้นไปที่ Users > (เลือก user) > Role mapping > Assign role ให้พนักงานแต่ละคนตามตำแหน่งจริง
(ในระยะยาว ควร sync role นี้มาจาก HRIS แทนการตั้งเองทีละคน — ดู Section 6 ของ Workflow)

## 4. เชื่อมกับ AD ขององค์กร (ถ้ามี)
User federation > Add provider > ldap
- กรอก Connection URL ของ AD จริง (ต้องขอจากทีม IT ภายในองค์กร)
- Import users ครั้งแรก แล้วตั้ง sync period ให้ sync ทุกวัน

## 5. ทดสอบว่าใช้งานได้
เปิด URL นี้ในเบราว์เซอร์ (ควร redirect ไปหน้า login ของ Keycloak):
```
http://localhost:8081/realms/netka-academy/protocol/openid-connect/auth?client_id=netka-frontend&response_type=code&redirect_uri=http://localhost:3000
```

## 6. Security hardening (Reset Password / Login Lockout / MFA)

> **ทำไมต้องมีขั้นตอนนี้:** ทุกอย่างข้างบน (Realm, Client, Roles) ตั้งผ่าน Admin Console ด้วยมือ — `docker-compose.yml` ไม่มี realm export/import file ผูกไว้ ถ้า `keycloak_data` volume ถูกลบ/สร้างใหม่วันหนึ่ง การตั้งค่าด้านความปลอดภัยด้านล่างนี้จะหายไปเงียบๆ โดยไม่มีใครรู้ตัว จนกว่าจะมีเหตุการณ์จริง — ให้รันสคริปต์นี้แทนการคลิกเองทุกครั้งหลัง environment ใหม่/volume ใหม่

### 6.1 Forgot Password + Brute-force protection

> **P1 / legacy blocked:** `scripts/keycloak-hardening.sh` ถูก deprecate และ fail-closed ด้วย exit code `3` เพราะเคยฝังค่า brute-force ที่ยังไม่มี policy approval และเขียน Keycloak ทันที ห้ามนำสำเนาเก่าหรือคำสั่งจาก shell history มารันแทน

- **Brute-force / login lockout:** ใช้ controlled baseline ในข้อ 6.5 เท่านั้น โดยต้อง plan → AG02/Human Review → approved apply → verify
- **Forgot password (`resetPasswordAllowed`):** legacy script ไม่ตั้งค่านี้อีก และ baseline ปัจจุบันยังไม่เป็นเจ้าของ control นี้ สถานะคือ `MISSING_DEPENDENCY` จนกว่าจะมี requirement/policy owner และงาน versioned ที่อนุมัติ ห้ามเปิดด้วยคำสั่งเฉพาะกิจเพื่อข้าม gate

### 6.2 SMTP (จำเป็นสำหรับอีเมล reset password ให้ส่งได้จริง)
Realm settings > Email — กรอก SMTP host/port/username/password ขององค์กร (หรือใช้ผู้ให้บริการอีเมลธุรกรรม เช่น Resend) แล้วกด "Test connection" ก่อนบันทึก — ตอนนี้ `docker-compose.yml` ยังไม่มีค่า SMTP ตั้งไว้ ต้องกรอกเองในขั้นตอนนี้เป็นครั้งแรก

### 6.3 Audit logging (login events + admin events) — อัตโนมัติผ่านสคริปต์

> **ทำไมต้องมีขั้นตอนนี้:** เหตุผลเดียวกับ 6.1 — ตั้งผ่าน Admin Console ด้วยมือ ไม่มี realm export/import ผูกไว้ ถ้า `keycloak_data` volume หาย การตั้งค่านี้จะหายไปเงียบๆ ด้วย ให้รันสคริปต์นี้แทนการคลิกเองทุกครั้งหลัง environment ใหม่/volume ใหม่ (ตรวจพบจาก security audit วันที่ 2026-08-17 ว่า `events_enabled`/`admin_events_enabled` เป็น `false` มาตลอด — ไม่มี audit trail ของ admin action ใดๆ รวมถึงตอน admin impersonate user เลย)

```powershell
docker exec --env-file .secrets/keycloak-admin.env -i netka-keycloak sh < scripts/keycloak-audit-logging.sh
```
สคริปต์นี้ (`scripts/keycloak-audit-logging.sh`) รันซ้ำได้ปลอดภัย (idempotent) — เปิด:
- **`eventsEnabled`**: บันทึก login event (login สำเร็จ/ล้มเหลว ฯลฯ) ลงตาราง `event_entity`
- **`adminEventsEnabled`** + **`adminEventsDetailsEnabled`**: บันทึก admin action ทุกครั้ง (รวมถึง admin impersonate user) พร้อมรายละเอียด request/response ลงตาราง `admin_event_entity`
- **`eventsExpiration`**: ตั้งไว้ 7,776,000 วินาที (90 วัน) — event เก่ากว่านี้จะถูกล้างอัตโนมัติ ไม่ให้ตารางโตไม่มีที่สิ้นสุด

ไม่ต้อง restart Keycloak — เป็นการเปลี่ยน realm config ธรรมดา มีผลทันทีกับ session ที่ล็อกอินอยู่โดยไม่กระทบการใช้งาน (ยืนยันแล้วบน Keycloak 25.0.6 ที่ใช้อยู่ในโปรเจกต์นี้)

### 6.4 บังคับ MFA (OTP) เฉพาะบัญชี admin — ทำมือผ่าน Admin Console
ไม่ได้ทำเป็นสคริปต์อัตโนมัติ เพราะเป็นการแก้ authentication flow ซึ่งกระทบการ login ของทุก role พร้อมกันถ้าตั้งผิด ควรทำผ่าน UI แล้วทดสอบ login จริงก่อนใช้งาน:
1. Authentication > Flows > เลือก flow "browser" > Duplicate ตั้งชื่อใหม่ เช่น `browser-admin-otp`
2. ใน flow ใหม่ เพิ่ม **subflow** หลัง "Username Password Form" ตั้ง alias เช่น `admin-otp` และตั้ง requirement เป็น **Conditional** (ต้องเป็น subflow เพราะ condition อยู่ใน execution เดี่ยวไม่ได้)
3. ใต้ subflow นั้นเพิ่ม condition "Condition - User Role" ตั้งเป็น **Required**, กำหนด role = `admin` และปิด Negate output
4. ใต้ subflow เดียวกันเพิ่ม step "OTP Form" ตั้งเป็น **Required**
5. **หยุดที่ draft flow และห้าม bind ผ่าน UI:** รัน plan ตามข้อ 6.5, ส่งให้ AG02/Human Review และให้ approved apply ของ `keycloak-security-baseline.sh` ตรวจโครงสร้างแล้ว bind `Browser Flow` เป็น `browser-admin-otp`; `scripts/keycloak-admin-mfa.sh` ถูก deprecate/fail-closed และห้ามใช้
6. หลัง approved apply เท่านั้นจึงทดสอบ login ด้วยบัญชี admin (ต้องเจอหน้าตั้งค่า/กรอก OTP) และบัญชี employee/manager/executive อีกอย่างละ 1 บัญชี (ต้อง login ได้ปกติ ไม่มี OTP prompt) แล้วบันทึก evidence ID ตามข้อ 6.5 ก่อนถือว่า gate ครบ

### 6.5 Controlled security baseline (plan ก่อน apply + verification evidence)

> **สถานะนโยบาย: `HUMAN_REVIEW_REQUIRED`** — โปรเจกต์ยังไม่มี security policy ที่อนุมัติค่าจำนวนครั้ง login ผิดและอายุ session ดังนั้นสคริปต์ใหม่นี้ไม่มี policy default และจะไม่เดาค่าให้ การเปลี่ยน brute-force/session/OTP browser flow เป็น security decision ที่ต้องผ่าน AG02/Human Gate ก่อน apply และการรันสคริปต์ไม่ใช่ Final Release

ใช้ `scripts/keycloak-security-baseline.sh` เป็น baseline แบบรวมสำหรับ:

- brute-force protection (`bruteForceProtected` และค่ารอ/lockout ที่อนุมัติแล้ว)
- SSO/client session idle และ max lifespan
- bind browser flow ที่บังคับ OTP เฉพาะ realm role ของ admin โดยสคริปต์จะตรวจโครงสร้าง flow ก่อน bind แต่จะ **ไม่สร้างหรือแก้ authentication flow** ให้เอง

สร้างไฟล์ที่ git-ignore เช่น `.secrets/keycloak-security-baseline.env` ด้วย keys ด้านล่าง ค่าใน comment เป็นเพียง **candidate สำหรับ discussion (`HUMAN_REVIEW_REQUIRED`) ไม่ใช่ค่าที่อนุมัติและไม่ควร copy ไป apply โดยไม่มี decision reference**:

```dotenv
# Connection/context (ตัวอย่างตรงกับ local Docker setup ปัจจุบัน)
KEYCLOAK_SERVER_URL=http://localhost:8080
KEYCLOAK_AUTH_REALM=master
KEYCLOAK_REALM=netka-academy
KEYCLOAK_ADMIN=admin
# KEYCLOAK_ADMIN_PASSWORD อยู่ใน .secrets/keycloak-admin.env ห้ามใส่ในไฟล์ที่ commit

# Candidate only — HUMAN_REVIEW_REQUIRED
# KC_BRUTE_FORCE_PERMANENT_LOCKOUT=false
# KC_BRUTE_FORCE_FAILURE_FACTOR=5
# KC_BRUTE_FORCE_WAIT_INCREMENT_SECONDS=60
# KC_BRUTE_FORCE_MAX_FAILURE_WAIT_SECONDS=900
# KC_BRUTE_FORCE_MAX_DELTA_TIME_SECONDS=43200
# KC_BRUTE_FORCE_QUICK_LOGIN_CHECK_MILLISECONDS=1000
# KC_BRUTE_FORCE_MIN_QUICK_LOGIN_WAIT_SECONDS=60
# KC_SSO_SESSION_IDLE_SECONDS=1800
# KC_SSO_SESSION_MAX_SECONDS=28800
# KC_CLIENT_SESSION_IDLE_SECONDS=1800
# KC_CLIENT_SESSION_MAX_SECONDS=28800
# KC_ADMIN_ROLE_NAME=admin
# KC_ADMIN_OTP_FLOW_ALIAS=browser-admin-otp
# KC_ADMIN_OTP_SUBFLOW_ALIAS=admin-otp

# เติมเมื่อมีหลักฐานจริงเท่านั้น
KC_BASELINE_HUMAN_APPROVAL_ID=
KC_BASELINE_APPLY_CONFIRM=
KC_ADMIN_OTP_TEST_EVIDENCE_ID=
```

ทุก policy key ที่ถูก comment ต้องถูกเลือกและกรอกอย่าง explicit ก่อนรัน แม้ใน plan mode เพื่อให้ plan ที่ review ตรงกับสิ่งที่จะ apply จริง

#### Dry-run/plan (ไม่มี login, network call หรือการเปลี่ยน Keycloak)

```powershell
docker exec --env-file .secrets/keycloak-admin.env --env-file .secrets/keycloak-security-baseline.env -e KC_BASELINE_MODE=plan -i netka-keycloak sh -s < scripts/keycloak-security-baseline.sh
```

ผลต้องขึ้นต้นด้วย `keycloak_security_baseline_plan_version=1`, แสดง `change.*` ทั้งหมด และมี `status=HUMAN_REVIEW_REQUIRED` โดยไม่มี password/token ใน output ให้นำ plan นี้ไปขอ Human Review ผ่าน AG02

#### Apply หลังได้รับอนุมัติเท่านั้น

ใส่ reference ที่ตรวจสอบย้อนหลังได้ใน `KC_BASELINE_HUMAN_APPROVAL_ID` และตั้ง `KC_BASELINE_APPLY_CONFIRM=APPLY_APPROVED_SECURITY_BASELINE` จากนั้นจึงรัน:

```powershell
docker exec --env-file .secrets/keycloak-admin.env --env-file .secrets/keycloak-security-baseline.env -e KC_BASELINE_MODE=apply -i netka-keycloak sh -s < scripts/keycloak-security-baseline.sh
```

Apply จะหยุดก่อนเขียนถ้า flow/subflow/role condition/OTP Form ไม่ตรงกับค่าที่ประกาศ และสามารถรันซ้ำด้วยค่าเดิมได้ (idempotent) หากสำเร็จจะรายงาน `status=APPLIED_NOT_RELEASED`

#### Verification และ evidence shape (read-only)

```powershell
docker exec --env-file .secrets/keycloak-admin.env --env-file .secrets/keycloak-security-baseline.env -i netka-keycloak sh -s < scripts/keycloak-security-verify.sh
```

Verifier อ่าน realm config, browser-flow binding, `CONDITIONAL` admin subflow, `Condition - user role` ที่เป็น `REQUIRED` และ `negate=false`, `OTP Form` ที่เป็น `REQUIRED`, และ TOTP credential ของสมาชิก role ปัจจุบัน ผลเป็น line-oriented evidence โดยไม่แสดง username/password/token:

```text
keycloak_security_verification_version=1
realm=netka-academy
evidence_generated_at_utc=YYYY-MM-DDTHH:MM:SSZ
credentials_redacted=true
check.<control>.expected=<approved-value>
check.<control>.actual=<observed-value>
check.<control>.result=PASS|FAIL
admin_otp_credential.member_index=<n> result=PASS|FAIL
check.adminOtpLiveLoginEvidence.result=HUMAN_REVIEW_REQUIRED|REFERENCED_NOT_INDEPENDENTLY_VERIFIED
summary.pass=<n>
summary.fail=<n>
summary.human_review_required=<n>
status=FAIL|HUMAN_REVIEW_REQUIRED|PASS_WITH_HUMAN_EVIDENCE_REFERENCE_NOT_RELEASED
```

Exit code `0` หมายถึง automated checks ผ่านและมี evidence reference, `1` หมายถึงมี control ไม่ตรง, `2` หมายถึง automated checks ผ่านแต่ยังขาด live-login evidence จากมนุษย์ ต้องทดสอบอย่างน้อย admin ที่มี/ไม่มี OTP ก่อน enrollment และ non-admin ตามข้อ 6.4 แล้วบันทึก artifact/decision ID ลง `KC_ADMIN_OTP_TEST_EVIDENCE_ID` สคริปต์อ้างอิง ID นี้แต่ไม่ได้ยืนยันเนื้อหาหลักฐานแทน reviewer

แหล่งอ้างอิง implementation: [Keycloak Admin REST API — Authentication Management](https://www.keycloak.org/docs-api/latest/rest-api/index.html#_authentication_management), [Keycloak Server Administration Guide — authentication-flow conditions](https://www.keycloak.org/docs/latest/server_admin/#conditions-in-conditional-flows), และ source ของ Keycloak 25.0.6 ที่กำหนด provider/config keys `conditional-user-role`, `condUserRole`, `negate`: [ConditionalRoleAuthenticatorFactory.java](https://github.com/keycloak/keycloak/blob/25.0.6/services/src/main/java/org/keycloak/authentication/authenticators/conditional/ConditionalRoleAuthenticatorFactory.java)

## 7. เชื่อมต่อ SSO กับ Microsoft 365 (Azure AD / Microsoft Entra ID)

> เพิ่มเป็น **อีกตัวเลือกหนึ่งควบคู่กับ login เดิม** ไม่ได้แทนที่ — ผู้ใช้จะเห็นปุ่ม "Microsoft" เพิ่มขึ้นมาในหน้า login ของ Keycloak แต่บัญชี username/password เดิมยังใช้งานได้ตามปกติ
>
> ขั้นตอน 7.1 ต้องทำโดยแอดมิน Microsoft 365/Azure ขององค์กร (Claude เข้าไปทำแทนใน Azure Portal ไม่ได้ ไม่มีสิทธิ์เข้าถึง tenant) ส่วน 7.2–7.4 ทำใน Keycloak Admin Console เหมือนขั้นตอนอื่นๆ ในเอกสารนี้

### 7.1 สร้าง App Registration ใน Azure Portal
ไปที่ https://portal.azure.com > Microsoft Entra ID > App registrations > New registration
- Name: `Netka Academy SSO` (หรือชื่อที่สื่อความหมาย)
- Supported account types: เลือก **"Accounts in this organizational directory only (Single tenant)"** — จำกัดให้ล็อกอินได้เฉพาะบัญชี M365 ขององค์กรเราเท่านั้น อย่าเลือก multitenant
- Redirect URI: platform เลือก **Web** ใส่ค่านี้เป๊ะๆ (ต้องตรงตัวอักษรทุกตัว):
  ```
  http://localhost:8081/realms/netka-academy/broker/microsoft/endpoint
  ```
  ถ้าในอนาคตเปิดให้เข้าถึงจากนอกเครื่อง (เช่นผ่าน ngrok หรือ domain จริง) ต้องกลับมาเพิ่ม redirect URI ตัวใหม่ที่นี่ด้วย — คู่กับการแก้ `KC_HOSTNAME` ในทุกจุดเช่นเดียวกับ Keycloak เอง

หลังสร้างเสร็จ จด 2 ค่านี้จากหน้า Overview ไว้:
- **Application (client) ID**
- **Directory (tenant) ID**

จากนั้น Certificates & secrets > New client secret > คัดลอกค่า **Value** ทันที (แสดงให้เห็นครั้งเดียว ถ้าพลาดต้องสร้างใหม่)

ไปที่ API permissions > ตรวจว่ามี Microsoft Graph (Delegated) ครบ: `openid`, `profile`, `email`, `User.Read` (ปกติมีให้เป็นค่าเริ่มต้นอยู่แล้ว) > กด **Grant admin consent**

### 7.2 เพิ่ม Identity Provider ใน Keycloak
ใช้ **generic OpenID Connect** แทนเทมเพลต "Microsoft" สำเร็จรูป — เพราะระบุ tenant เฉพาะองค์กรได้ตรงกว่า (Keycloak 25 ที่ใช้อยู่ ไม่รับประกันว่ามีเทมเพลต Microsoft สำเร็จรูปในตัว)

Admin Console (http://localhost:8081) > realm `netka-academy` > Identity providers > Add provider > **OpenID Connect v1.0**
- Alias: `microsoft`
- Discovery endpoint (Keycloak จะดึง endpoint อื่นมาเติมให้อัตโนมัติ):
  ```
  https://login.microsoftonline.com/<TENANT_ID>/v2.0/.well-known/openid-configuration
  ```
  แทน `<TENANT_ID>` ด้วย Directory (tenant) ID จากขั้นตอน 7.1
- Client ID / Client Secret: จาก Azure App Registration ที่สร้างไว้
- Default scopes: `openid profile email`
- Store tokens: ปิดไว้ (ไม่จำเป็นต้องเก็บ token ของ Microsoft)
- First login flow: ปล่อยเป็นค่าเริ่มต้น `first broker login` — ถ้าอีเมลจาก Microsoft ตรงกับ user เดิมใน Keycloak ระบบจะขึ้นหน้าให้ยืนยันก่อนเชื่อมบัญชี ไม่ merge อัตโนมัติแบบเงียบๆ (สำคัญ เพราะเราเลือกให้ 2 วิธี login อยู่คู่กัน ไม่ใช่แทนที่)

บันทึกแล้วเช็คว่า "Hide on login page" ไม่ได้ติ๊กไว้ — ปุ่ม "Microsoft" จะโผล่ในหน้า login ของ `netka-academy` เอง ไม่ต้องแก้ frontend/NextAuth เพิ่ม เพราะ frontend คุยกับ Keycloak อยู่แล้ว ตัว broker ทำงานฝั่ง Keycloak ล้วนๆ

### 7.3 ตั้ง Default Role ให้ user ที่ล็อกอินผ่าน Microsoft ครั้งแรก
ผู้ใช้ที่ล็อกอินผ่าน Microsoft ครั้งแรกจะถูกสร้างเป็น user ใหม่ใน Keycloak แต่ยังไม่มี role (employee/manager/executive/admin) ตาม Permission Matrix — ให้ตั้ง baseline ไว้ก่อนกันคนใหม่เข้าระบบแล้วไม่มีสิทธิ์อะไรเลย:
Realm settings > User registration > Default roles > เพิ่ม `employee`
แล้วให้ admin ไปปรับ role เพิ่มทีหลังตาม Users > Role mapping เหมือนบัญชีทั่วไป (ดู Section 3)

### 7.4 ทดสอบ
เปิด http://localhost:3000 (หรือ deep link ตรงไป Keycloak) ต้องเห็นปุ่ม "Microsoft" เพิ่มมาในหน้า login คู่กับช่อง username/password เดิม — ลอง login ด้วยบัญชี M365 จริง 1 บัญชี ต้องเจอหน้า "Review profile info" ก่อนสร้างบัญชีเชื่อมครั้งแรก แล้วเข้าระบบได้ตามปกติ จากนั้นลอง login ด้วยบัญชี username/password เดิมอีก 1 บัญชี เพื่อยืนยันว่ายังใช้ได้ปกติไม่ถูกตัดออก
