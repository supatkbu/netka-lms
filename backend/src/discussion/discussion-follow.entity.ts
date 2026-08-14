import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Backs the header's "หัวข้อที่ติดตาม" button and the "new topic in a
// followed product" notification — a user can follow a specific topic or a
// whole product tag. No DB-level unique index here (topicId/productTag are
// each nullable depending on followType, and Postgres treats NULLs as
// distinct for uniqueness purposes, so a multi-column unique index
// wouldn't actually prevent a duplicate follow) — duplicate-follow
// prevention is a real check-then-insert in the service instead, same
// pattern as several other non-Enrollment relations in this app.
@Entity("discussion_follows")
export class DiscussionFollow {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column()
  userId: string;

  @Column({ type: "enum", enum: ["topic", "product"] })
  followType: "topic" | "product";

  @Column({ nullable: true })
  topicId?: string;

  @Column({ nullable: true })
  productTag?: string;

  @CreateDateColumn()
  createdAt: Date;
}
