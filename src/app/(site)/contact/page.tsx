import { Turn } from "@/components/turn";
import { addOnLine, NAME, site } from "@/site/site";

export const metadata = { title: "ติดต่อ", description: `ช่องทางติดต่อ ${NAME}` };

const LINK = "link font-semibold";

export default function ContactPage() {
  const { contact, operator, lineId } = site;
  return (
    <Turn>
      <div className="max-w-2xl space-y-5 text-lg leading-relaxed">
        <h1 className="text-5xl leading-snug font-bold">ติดต่อ</h1>
        {contact ? (
          <p>
            ถามเรื่องการใช้งาน แจ้งปัญหา หรือใช้สิทธิเกี่ยวกับข้อมูลส่วนบุคคลของคุณ ส่งอีเมลมาที่{" "}
            <a href={`mailto:${contact}`} className={LINK}>
              {contact}
            </a>
          </p>
        ) : (
          <p>ยังไม่มีอีเมลติดต่อ จะใส่ไว้ตรงนี้ก่อนเปิดให้ลูกค้าใช้งาน</p>
        )}
        <p>
          อย่าส่งรูปบิลหรือเลขผู้เสียภาษีมาในอีเมล ถ้าถามเรื่องรายการไหน บอกวันที่และเวลาที่ส่งบิลก็พอ
        </p>
        {lineId && (
          <p>
            บอทใน LINE คือ{" "}
            <a href={addOnLine(lineId)} className={LINK}>
              {lineId}
            </a>{" "}
            ในแชทนั้นระบบเป็นผู้ตอบ ไม่มีคนอ่านข้อความ
          </p>
        )}
        {operator && <p>ผู้ให้บริการ: {operator}</p>}
      </div>
    </Turn>
  );
}
