import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// The 9 real categories from the Discussion spec — seeded once (see
// DiscussionCategoryService.onModuleInit), same "seed if empty" convention
// as CompetencyService/RoleTierService. Per-category topic/reply/unanswered
// counts and "latest topic" are NOT stored here — computed live at read
// time from real DiscussionTopic rows, same recompute-on-read convention as
// TeamService.getTeamDashboard's product/skill aggregations.
@Entity("discussion_categories")
export class DiscussionCategory {
  @PrimaryGeneratedColumn("uuid")
  categoryId: string;

  @Column({ unique: true })
  key: string;

  @Column()
  name: string;

  @Column({ nullable: true })
  description?: string;

  @Column({ default: 0 })
  sortOrder: number;

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
