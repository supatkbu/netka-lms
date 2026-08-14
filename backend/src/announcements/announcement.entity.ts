import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// ประกาศ/ข่าวสารที่หัวหน้างานส่งถึงทีมตัวเองโดยตรง — ปิด gap ที่เดิมไม่มี
// ช่องทางสื่อสารแบบ broadcast จากหัวหน้างานเลย (มีแต่ feedback แบบ 1-ต่อ-1
// ใน profile/feedback.entity.ts) เก็บไว้เป็นประวัติ ณ ที่นี้ ส่วนการแจ้งเตือน
// จริงถึงลูกทีมแต่ละคนทำผ่าน NotificationsService.notifyAnnouncement (fan-out
// เป็น Notification 1 แถวต่อคน ให้ขึ้น bell เดิมที่มีอยู่แล้ว)
@Entity("announcements")
export class Announcement {
  @PrimaryGeneratedColumn("uuid")
  announcementId: string;

  @Column()
  authorId: string;

  @Column({ nullable: true })
  authorDisplayName?: string;

  @Column()
  title: string;

  @Column({ type: "text" })
  body: string;

  // จำนวนลูกทีมที่ได้รับตอนส่ง — เก็บไว้ให้หัวหน้างานเห็นว่าประกาศนี้ถึงกี่คน
  // จริง (ทีมอาจเปลี่ยนสมาชิกภายหลัง ตัวเลขนี้คือ ณ เวลาที่ส่งจริง)
  @Column({ type: "int", default: 0 })
  recipientCount: number;

  @CreateDateColumn()
  createdAt: Date;
}
