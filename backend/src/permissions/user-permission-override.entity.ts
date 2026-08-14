import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

// Per-user exception to their role tier's default permission set (see
// role-tier.entity.ts's RoleTierDefinition.permissions — the real, admin-
// authored catalog this must match strings from). One row per (user,
// permission): granted=true elevates this one user above what their role
// normally allows; granted=false revokes something their role would
// otherwise grant. Absence of a row means "use the role default" — most
// users have zero rows here, same additive-only convention as the rest of
// this app's admin-authored data.
@Entity("user_permission_overrides")
@Index(["userId", "permissionKey"], { unique: true })
export class UserPermissionOverride {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column()
  userId: string;

  @Column({ nullable: true })
  userDisplayName?: string;

  @Column()
  permissionKey: string;

  @Column()
  granted: boolean;

  @Column({ nullable: true })
  setByAdminId?: string;

  @Column({ nullable: true })
  setByAdminDisplayName?: string;

  @CreateDateColumn()
  createdAt: Date;
}
