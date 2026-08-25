import { Column, Entity, PrimaryColumn, UpdateDateColumn } from "typeorm";

@Entity("learning_time_daily")
export class LearningTimeDaily {
  @PrimaryColumn()
  userId: string;

  // YYYY-MM-DD calendar date in Asia/Bangkok.
  @PrimaryColumn({ type: "date" })
  learningDate: string;

  @Column({ type: "float", default: 0 })
  seconds: number;

  @UpdateDateColumn()
  updatedAt: Date;
}
