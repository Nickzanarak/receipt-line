import type { Answer } from "@/chat/types";

const text = (words: string): Answer => ({ kind: "text", text: words });

/** What we say when there is nothing to fill in. */
export const SAY = {
  outOfOrder: text("ระบบขัดข้องชั่วคราวครับ รับข้อความไว้แล้ว เดี๋ยวทำต่อให้อัตโนมัติ"),
  gaveUp: text("ขอโทษครับ ลองหลายครั้งแล้วยังทำรายการนี้ไม่สำเร็จ ช่วยส่งใหม่อีกครั้งนะครับ"),
} satisfies Record<string, Answer>;
