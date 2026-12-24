import { Body, Controller, Get, Injectable, Module, Patch, Req } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { IsBoolean, IsHexColor, IsOptional, IsString, IsUrl } from "class-validator";
import { Roles } from "../auth/roles.guard";
import { KeycloakAdminClient } from "../common/keycloak/keycloak-admin.client";
import { KeycloakAdminModule } from "../common/keycloak/keycloak-admin.module";
import { SystemSettings } from "./system-settings.entity";

const SETTINGS_ID = "default";

class UpdateSystemSettingsDto {
  @IsOptional() @IsString() orgName?: string;
  @IsOptional() @IsUrl({ require_tld: false }) orgLogoUrl?: string;
  @IsOptional() @IsHexColor() primaryColor?: string;
  @IsOptional() @IsBoolean() notifyInApp?: boolean;
  @IsOptional() @IsBoolean() notifyEmail?: boolean;
  @IsOptional() @IsBoolean() notifyLine?: boolean;
  @IsOptional() @IsBoolean() otpSetupEnabled?: boolean;
}

@Injectable()
export class SystemSettingsService {
  constructor(@InjectRepository(SystemSettings) private repo: Repository<SystemSettings>) {}

  async get(): Promise<SystemSettings> {
    const existing = await this.repo.findOneBy({ id: SETTINGS_ID });
    if (existing) return existing;
    return this.repo.save(this.repo.create({ id: SETTINGS_ID }));
  }

  async update(dto: UpdateSystemSettingsDto, updatedBy: string): Promise<SystemSettings> {
    const current = await this.get();
    if (dto.orgName !== undefined) current.orgName = dto.orgName;
    if (dto.orgLogoUrl !== undefined) current.orgLogoUrl = dto.orgLogoUrl;
    if (dto.primaryColor !== undefined) current.primaryColor = dto.primaryColor;
    if (dto.notifyInApp !== undefined) current.notificationChannelsEnabled.inApp = dto.notifyInApp;
    if (dto.notifyEmail !== undefined) current.notificationChannelsEnabled.email = dto.notifyEmail;
    if (dto.notifyLine !== undefined) current.notificationChannelsEnabled.line = dto.notifyLine;
    if (dto.otpSetupEnabled !== undefined) current.otpSetupEnabled = dto.otpSetupEnabled;
    current.updatedBy = updatedBy;
    return this.repo.save(current);
  }
}

// GET   /system-settings — ค่าปัจจุบัน (ทุกคนที่ login แล้วอ่านได้ — ไม่มีอะไร
//                            เป็นความลับ, และ otpSetupEnabled ต้องให้ทุก role
//                            เช็คได้เพื่อโชว์/ซ่อนปุ่ม "ตั้งค่า 2FA" ของตัวเอง)
// GET   /system-settings/my-login — identity providers (เช่น "microsoft") ที่บัญชี
//                            ของคนที่ login อยู่ผูกไว้ ใช้ซ่อนปุ่ม "ตั้งค่า 2FA" ของ
//                            Keycloak สำหรับคนที่เข้าผ่าน Microsoft: login ผ่าน IdP
//                            ไม่ผ่าน OTP form ของ Keycloak (ไม่มี post-broker flow)
//                            คนกลุ่มนี้ใช้ MFA ของ Microsoft 365 แทน
// PATCH /system-settings — แก้ไข (admin เท่านั้น)
@Controller("system-settings")
export class SystemSettingsController {
  constructor(
    private readonly service: SystemSettingsService,
    private readonly keycloak: KeycloakAdminClient,
  ) {}

  @Get()
  get() {
    return this.service.get();
  }

  // null = ตรวจไม่ได้ (Keycloak admin ล้มเหลว) ให้ frontend ซ่อนปุ่มไว้ก่อน ไม่ fail-open
  @Get("my-login")
  async myLogin(@Req() req: any): Promise<{ identityProviders: string[] | null; hasPassword: boolean | null }> {
    const userId: string | undefined = req.user?.sub;
    if (!userId) return { identityProviders: null, hasPassword: null };
    try {
      return await this.keycloak.getUserLoginMethods(userId);
    } catch {
      return { identityProviders: null, hasPassword: null };
    }
  }

  @Patch()
  @Roles("admin")
  update(@Body() dto: UpdateSystemSettingsDto, @Req() req: any) {
    return this.service.update(dto, req.user.sub);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([SystemSettings]), KeycloakAdminModule],
  controllers: [SystemSettingsController],
  providers: [SystemSettingsService],
})
export class SystemSettingsModule {}
