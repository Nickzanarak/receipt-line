import { Sheet } from "@/components/sheet";

// The real front page comes in part F.
export default function Home() {
  return (
    <Sheet>
      <h1 className="text-2xl font-semibold">อ่านบิล จดรายรับรายจ่าย</h1>
      <p className="mt-2 text-quiet">เว็บนี้กำลังสร้าง</p>
      <a href="/login" className="mt-6 inline-block underline">
        เข้าสู่ระบบ
      </a>
    </Sheet>
  );
}
