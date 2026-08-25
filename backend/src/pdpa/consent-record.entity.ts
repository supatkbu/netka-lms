import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Append-only evidence that a user saw a specific Privacy Notice. This is an
// acknowledgement record, not blanket consent for LMS data processing. The
// legacy consentType column is retained for backwards-compatible schema/data;
// recordType and noticeVersion carry the legally meaningful semantics.
@Entity("consent_records")
export class ConsentRecord {
  @PrimaryGeneratedColumn("uuid")
  consentId: string;

  @Column()
  userId: string;

  @Column({ type: "enum", enum: ["data_processing"], default: "data_processing" })
  consentType: "data_processing";
  @Column({ type: "varchar" })
  recordType: "privacy_notice_acknowledgement" | "legacy_data_processing_consent";

  @Column({ nullable: true })
  noticeVersion?: string;


  @Column()
  granted: boolean;

  @Column({ nullable: true })
  source?: string;

  @CreateDateColumn()
  createdAt: Date;
}
