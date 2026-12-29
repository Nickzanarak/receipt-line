import { Suspense } from "react";
import { PartButton } from "@/app/app/settings/everything/part-button";
import { requireActor } from "@/auth/current";
import { BackLink } from "@/components/back-link";
import { Loading } from "@/components/pen";
import { Turn } from "@/components/turn";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { partsOf } from "@/export/everything-zip";

export const metadata = { title: "โหลดข้อมูลทั้งหมด" };

export default function EverythingPage() {
  return (
    <Turn>
      <div className="max-w-xl">
        <BackLink href="/app/settings">ตั้งค่า</BackLink>
        <h1 className="mb-3 text-4xl leading-snug font-bold">โหลดข้อมูลทั้งหมด</h1>
        <Suspense fallback={<Loading />}>
          <Everything />
        </Suspense>
      </div>
    </Turn>
  );
}

const megabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024 / 1024)).toLocaleString("en")} MB`;

async function Everything() {
  const { userId, businessId } = await requireActor("/app/settings/everything");
  const { entries, bills, parts } = await withScope(getDb(), { userId }, (tx) => partsOf(tx, businessId));
  if (entries === 0) return <p className="slip">ยังไม่มีรายการให้โหลด</p>;
  const isWhole = parts.length === 1;
  return (
    <div className="slip">
      <p>
        ได้ไฟล์ ZIP ที่มีรายการทั้งหมด {entries.toLocaleString("en")} รายการเป็น Excel และรูปบิล{" "}
        {bills.toLocaleString("en")} ไฟล์ รวมรายการในถังขยะด้วย
      </p>
      <p className="mt-2 text-quiet">
        ถ้าไฟล์ใหญ่ โหลดบนคอมพิวเตอร์หรือผ่าน Wi-Fi จะสะดวกกว่า แตกไฟล์ก่อน แล้วลิงก์ใน Excel จะเปิดรูปบิลได้
      </p>
      {!isWhole && (
        <p className="mt-2 text-quiet">
          ข้อมูลมีมาก จึงแบ่งเป็น {parts.length} ส่วน โหลดให้ครบทุกส่วน แล้วแตกไฟล์ไว้ในโฟลเดอร์เดียวกัน Excel อยู่ในส่วนที่ 1
        </p>
      )}
      <ul className="mt-5 space-y-3">
        {parts.map((bytes, i) => (
          <li key={i}>
            <PartButton part={i + 1}>{`${isWhole ? "โหลดข้อมูลทั้งหมด" : `โหลดส่วนที่ ${i + 1}`} (${megabytes(bytes)})`}</PartButton>
          </li>
        ))}
      </ul>
    </div>
  );
}
