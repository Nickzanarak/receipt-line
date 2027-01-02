import type { ReactNode } from "react";
import { Said } from "@/app/(site)/chat";
import { Start } from "@/app/(site)/start";
import { Turn } from "@/components/turn";
import { KEEP_DAYS, MAX_FILE_MB, MAX_PDF_PAGES } from "@/entries/allowance";
import { CHANGES, MENU_WORDS, NOTES, WHENS } from "@/site/examples";

export const metadata = {
  title: "วิธีใช้",
  description: "วิธีส่งบิล พิมพ์จด แก้ ลบ ดูยอดรวม และโหลดเป็น Excel",
};

/** The things people do, in the order in which they first need them. */
export default function HowPage() {
  return (
    <Turn>
      <div className="max-w-3xl">
        <h1 className="text-5xl leading-snug font-bold">วิธีใช้</h1>
        <Part title="เริ่มใช้งาน">
          <p>
            เพิ่มบอทเป็นเพื่อนใน LINE กดปุ่ม เริ่มใช้งาน แล้วใส่รหัสเชิญกับข้อมูลร้าน เข้าสู่ระบบด้วยบัญชี LINE
            ที่ใช้อยู่ ไม่ต้องตั้งรหัสผ่าน
          </p>
        </Part>
        <Part title="ส่งบิล">
          <p>
            ถ่ายรูปบิลแล้วส่งในแชท หนึ่งรูปต่อหนึ่งใบ ให้เห็นยอดเงินชัด ส่งหลายรูปพร้อมกันได้ ไฟล์ PDF
            ส่งได้ไม่เกิน {MAX_PDF_PAGES} หน้า และทุกไฟล์ไม่เกิน {MAX_FILE_MB} MB
          </p>
          <p>
            สักครู่จะได้การ์ดสรุปกลับมา ถ้ามีตัวหนังสือสีแดง แปลว่ามีช่องที่ AI ไม่แน่ใจ ดูช่องนั้นก่อน แล้วกด ถูกต้อง หรือ แก้ไข
          </p>
        </Part>
        <Part title="ไม่มีบิล พิมพ์จดเอง">
          <Examples of={NOTES} />
        </Part>
        <Part title="เตือนจ่าย และรายการประจำ">
          <Examples of={WHENS} />
          <p>
            บิลที่ส่งรูปมาก็ตั้งได้ ตอบกลับการ์ดว่า ครบกำหนด 15/1 หรือเลือกวันบนเว็บ บอทเตือนใน LINE ราว 8 โมงเช้าก่อนถึงวัน 1 วัน
            และอีกครั้งถ้าเลยกำหนดแล้วยังไม่จ่าย
          </p>
          <p>ทุกวันที่ 1 บอทสรุปเดือนที่แล้วให้ด้วย ทั้งหมดนี้ไม่เกินวันละครั้ง และปิดได้ที่ ตั้งค่า บนเว็บ</p>
        </Part>
        <Part title="แก้หรือลบ">
          <p>กดค้างที่การ์ดของรายการนั้น เลือก ตอบกลับ แล้วพิมพ์สิ่งที่ถูกต้อง</p>
          <Examples of={CHANGES} />
          <p>กดปุ่ม ลบ บนการ์ดเพื่อลบ ถ้าเปลี่ยนใจ กู้คืนจากถังขยะบนเว็บได้ภายใน {KEEP_DAYS} วัน</p>
          <p>ถ้ากดยกเลิกข้อความรูปบิลใน LINE รูปจะถูกลบถาวรทันที เหลือแค่ตัวเลขในถังขยะ</p>
        </Part>
        <Part title="ดูยอดรวม">
          <Examples of={MENU_WORDS} />
          <p>บนเว็บดูได้ละเอียดกว่า แยกตามหมวด เลือกเดือน ค้นหา และเปิดรูปบิลของรายการที่ส่งรูปมา</p>
        </Part>
        <Part title="โหลดเป็น Excel">
          <p>
            เปิดเว็บ ไปที่ รายการ แล้วกด โหลดเป็น Excel เลือกช่วงวันที่ได้ ถ้าอยากได้รูปบิลด้วย ไปที่ ตั้งค่า
            แล้วเลือก โหลดข้อมูลทั้งหมด
          </p>
        </Part>
        <div className="mt-14">
          <Start />
        </div>
      </div>
    </Turn>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="slip mt-9 space-y-4 text-lg leading-relaxed">
    <h2 className="text-2xl font-bold">{title}</h2>
    {children}
  </section>
);

const Examples = ({ of }: { of: { type: string; means: string }[] }) => (
  <dl className="space-y-3">
    {of.map(({ type, means }) => (
      <div key={type} className="sm:grid sm:grid-cols-[17rem_1fr] sm:items-center sm:gap-5">
        <dt>
          <Said>{type}</Said>
        </dt>
        <dd className="mt-1 sm:mt-0">{means}</dd>
      </div>
    ))}
  </dl>
);
