import Link from "next/link";
import { QUESTIONS } from "@/app/(site)/questions";
import { Said } from "@/app/(site)/said";
import { SampleChat } from "@/app/(site)/sample-chat";
import { SampleMonth } from "@/app/(site)/sample-month";
import { Start } from "@/app/(site)/start";
import { KEEP_DAYS, MAX_PDF_PAGES } from "@/entries/allowance";

const H2 = "text-3xl leading-snug font-bold text-balance";

const WAYS = [
  { said: "📷 รูปบิล", title: "ถ่ายบิลหรือส่งสลิป", about: `รับรูปถ่าย สลิปธนาคาร และ PDF ไม่เกิน ${MAX_PDF_PAGES} หน้า ส่งหลายรูปพร้อมกันได้` },
  { said: "กาแฟ 65", title: "ไม่มีบิลก็พิมพ์", about: "พิมพ์ชื่อรายการตามด้วยยอด ส่วนเงินเข้าให้ขึ้นต้นด้วยคำว่า ขาย" },
  { said: "ยอด 70", title: "ผิดก็บอกในแชท", about: `ตอบกลับการ์ดแล้วพิมพ์สิ่งที่ถูกต้อง ลบแล้วยังเอากลับมาได้ ${KEEP_DAYS} วัน` },
];

export default function FrontPage() {
  return (
    <>
      <section className="grid items-center gap-12 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <h1 className="text-[clamp(2.25rem,6vw,3.75rem)] leading-[1.35] font-bold text-balance">
            <span className="inline-block">ส่งรูปบิลใน LINE</span> <span className="inline-block">เดี๋ยวจดให้</span>
          </h1>
          <p className="mt-4 mb-7 max-w-xl text-lg leading-relaxed">
            AI อ่านร้าน วันที่ ยอดเงิน และ VAT จากรูป แล้วจดเป็นรายรับรายจ่ายของร้านคุณ ช่องไหนอ่านไม่ชัดจะเตือนให้ดูก่อน
            ส่วนยอดเงิน ดูบนการ์ดทุกครั้ง
          </p>
          <Start />
        </div>
        <SampleChat />
      </section>

      <section className="mt-24">
        <h2 className={H2}>คุยกับบอทแบบที่คุยกับคน</h2>
        <ul className="mt-8 grid gap-x-10 gap-y-9 md:grid-cols-3">
          {WAYS.map(({ said, title, about }) => (
            <li key={title}>
              <Said>{said}</Said>
              <h3 className="mt-4 text-lg font-bold">{title}</h3>
              <p className="mt-1">{about}</p>
            </li>
          ))}
        </ul>
        <Link href="/how" className="mt-6 inline-flex min-h-11 items-center font-semibold text-brand underline">
          ดูวิธีใช้ทั้งหมด
        </Link>
      </section>

      <section className="mt-24 grid items-center gap-10 lg:grid-cols-[1fr_1.3fr]">
        <div>
          <h2 className={H2}>สิ้นเดือนไม่ต้องรื้อกองบิล</h2>
          <p className="mt-4 text-lg leading-relaxed">
            เปิดเว็บด้วยบัญชี LINE เดิม เห็นเงินเข้าเงินออกแยกตามหมวด ค้นหารายการเก่าได้ และรายการที่ส่งรูปมาเปิดดูรูปบิลได้
          </p>
          <p className="mt-3 text-lg leading-relaxed">
            ต้องส่งให้คนทำบัญชี ก็เลือกช่วงวันที่แล้วโหลดเป็น Excel แยกรายรับ รายจ่าย และ VAT มาให้แล้ว
          </p>
        </div>
        <SampleMonth />
      </section>

      <section className="mt-24 max-w-3xl">
        <h2 className={H2}>คำถามที่พบบ่อย</h2>
        <div className="mt-6 divide-y divide-field/40 border-y border-field/40">
          {QUESTIONS.map(({ question, answer }) => (
            <details key={question} className="group">
              <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 py-3 text-lg font-semibold">
                {question}
                <span aria-hidden="true" className="text-2xl text-brand group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="pb-5 leading-relaxed">{answer}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mt-24">
        <h2 className={`${H2} mb-6`}>เริ่มจากบิลใบล่าสุดของคุณ</h2>
        <Start />
      </section>
    </>
  );
}
