# การตั้งค่า Keycloak สำหรับ Netka Academy

> **สำคัญ:** `backend/.env` และ `frontend/.env.local` เป็นไฟล์จริงที่มีค่าเริ่มต้นกรอกไว้ให้แล้ว (ไม่ใช่แค่ `.env.example`) — คุณแค่ต้องเติม `KEYCLOAK_CLIENT_SECRET` ในขั้นตอนที่ 2 ด้านล่างเพียงค่าเดียว ที่เหลือใช้ได้เลย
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

### 6.1 Forgot Password + Brute-force protection (อัตโนมัติผ่านสคริปต์)
```powershell
# ดึงรหัสผ่านจริงจาก .secrets/keycloak-admin.env แทนการพิมพ์ตรงๆ (กันไม่ให้รหัสผ่านหลุดเข้า shell history/git)
docker exec -e KEYCLOAK_ADMIN_PASSWORD=$(Select-String -Path .secrets/keycloak-admin.env -Pattern '^KEYCLOAK_ADMIN_PASSWORD=' | ForEach-Object { $_.Line -replace '^KEYCLOAK_ADMIN_PASSWORD=', '' }) -i netka-keycloak sh < scripts/keycloak-hardening.sh
```
สคริปต์นี้ (`scripts/keycloak-hardening.sh`) รันซ้ำได้ปลอดภัย (idempotent) — เปิด 2 อย่าง:
- **Forgot password**: ปุ่ม "ลืมรหัสผ่าน" บนหน้า login จะใช้งานได้ (แต่ต้องตั้งค่า SMTP ก่อน อีเมลถึงจะส่งจริง — ดู 6.2)
- **Brute-force / login lockout**: ล็อกบัญชีชั่วคราวหลังพิมพ์รหัสผ่านผิด 5 ครั้ง เวลารอเพิ่มขึ้นทุกครั้งที่ผิด (สูงสุด 15 นาที)

### 6.2 SMTP (จำเป็นสำหรับอีเมล reset password ให้ส่งได้จริง)
Realm settings > Email — กรอก SMTP host/port/username/password ขององค์กร (หรือใช้ผู้ให้บริการอีเมลธุรกรรม เช่น Resend) แล้วกด "Test connection" ก่อนบันทึก — ตอนนี้ `docker-compose.yml` ยังไม่มีค่า SMTP ตั้งไว้ ต้องกรอกเองในขั้นตอนนี้เป็นครั้งแรก

### 6.3 บังคับ MFA (OTP) เฉพาะบัญชี admin — ทำมือผ่าน Admin Console
ไม่ได้ทำเป็นสคริปต์อัตโนมัติ เพราะเป็นการแก้ authentication flow ซึ่งกระทบการ login ของทุก role พร้อมกันถ้าตั้งผิด ควรทำผ่าน UI แล้วทดสอบ login จริงก่อนใช้งาน:
1. Authentication > Flows > เลือก flow "browser" > Duplicate ตั้งชื่อใหม่ เช่น `browser-admin-otp`
2. ใน flow ใหม่ เพิ่ม execution "Conditional OTP Form" หลัง "Username Password Form" ตั้งเป็น **Conditional**
3. ใต้ execution นั้น เพิ่ม sub-execution "Condition - User Role" ตั้งเป็น **Required** พร้อมกำหนด role = `admin`
4. เพิ่ม sub-execution "OTP Form" ตั้งเป็น **Required**
5. ไปที่ Realm settings > Security defenses... หรือ Authentication > Bindings ตั้ง "Browser Flow" ให้เป็น `browser-admin-otp` แทน `browser` เดิม
6. ทดสอบ login ด้วยบัญชี admin (ต้องเจอหน้าตั้งค่า OTP) และบัญชี employee/manager/executive อีกอย่างละ 1 บัญชี (ต้อง login ได้ปกติ ไม่มี OTP prompt) ก่อนถือว่าเสร็จ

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
