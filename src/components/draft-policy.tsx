import { Notice } from "@/components/notice";
import { Sheet } from "@/components/sheet";

/** Stands in for the real texts, which come in part F. */
export function DraftPolicy({ title }: { title: string }) {
  return (
    <Sheet>
      <h1 className="text-2xl font-semibold">{title}</h1>
      <Notice className="mt-4">
        ฉบับร่าง ใช้ระหว่างทดสอบระบบเท่านั้น ฉบับเต็มจะเผยแพร่ก่อนเปิดให้ลูกค้าใช้งาน
        และจะขอให้ยอมรับใหม่อีกครั้ง
      </Notice>
    </Sheet>
  );
}
