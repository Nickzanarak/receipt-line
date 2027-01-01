import Link from "next/link";
import { Chat } from "@/app/(site)/chat";
import { Gallery } from "@/app/(site)/gallery";
import { QUESTIONS } from "@/app/(site)/questions";
import { Reading } from "@/app/(site)/reading";
import { SampleMonth } from "@/app/(site)/sample-month";
import { Start } from "@/app/(site)/start";
import { LiveClip } from "@/components/live-clip";
import { Heading } from "@/components/pen";
import { Seen } from "@/components/seen";
import { DEEPER, Turn } from "@/components/turn";
import { KEEP_DAYS, MAX_PDF_PAGES } from "@/entries/allowance";

const WAYS = [
  { title: "ถ่ายบิลหรือส่งสลิป", about: `รับรูปถ่าย สลิปธนาคาร และ PDF ไม่เกิน ${MAX_PDF_PAGES} หน้า ส่งหลายรูปพร้อมกันได้` },
  { title: "ไม่มีบิลก็พิมพ์", about: "พิมพ์ชื่อรายการตามด้วยยอด ส่วนเงินเข้าให้ขึ้นต้นด้วยคำว่า ขาย" },
  { title: "ผิดก็บอกในแชท", about: `ตอบกลับการ์ดแล้วพิมพ์สิ่งที่ถูกต้อง ลบแล้วยังเอากลับมาได้ ${KEEP_DAYS} วัน` },
];

export default function FrontPage() {
  return (
    <Turn>
      <section className="grid gap-x-14 gap-y-7 [grid-template-areas:'say''start''bill''list'] lg:grid-cols-[5fr_7fr] lg:grid-rows-[auto_auto_1fr] lg:[grid-template-areas:'say_bill''list_bill''start_bill']">
        <div className="min-w-0 [grid-area:say] lg:pt-10">
          <div className="relative">
            <LiveClip pose="hello" style={{ "--after": "500ms" }} className="absolute right-0 -bottom-2 h-32 w-29 animate-pop lg:h-44 lg:w-40" />
            <h1 className="text-[clamp(2.6rem,4.9vw,4.4rem)] leading-[1.28] font-bold">
              {["บิลลายมือ", "ของป้าแจ๋ว", "ก็ถ่ายส่งมา"].map((line, i) => (
                <span key={line} style={{ "--i": i * 2 }} className="block animate-rise">
                  {line}
                </span>
              ))}
            </h1>
          </div>
          <p className="mt-4 max-w-[46ch] text-xl leading-relaxed">
            ส่งรูปเข้า LINE แล้วได้รายการแบบนี้กลับมา ช่องไหนไม่แน่ใจ จะเตือนหรือเว้นไว้ให้คุณเติม ส่วนยอดเงิน ดูบนการ์ดทุกครั้ง
          </p>
        </div>
        <Start className="[grid-area:start]" />
        <Reading />
      </section>

      <section className="mt-28">
        <Heading className="mb-9">ใบแบบนี้ก็ส่งได้</Heading>
        <Gallery />
        <p className="mt-7 text-quiet">ร้านและบิลทั้งหมดเป็นตัวอย่างที่แต่งขึ้น ส่วนยอดใต้รูปคือที่ AI อ่านได้</p>
      </section>

      <section className="mt-28 grid gap-x-20 gap-y-10 lg:grid-cols-[1fr_26rem]">
        <div>
          <Heading>คุยกับบอทแบบที่คุยกับคน</Heading>
          <Seen>
            <dl className="mt-6 max-w-xl text-lg">
              {WAYS.map(({ title, about }, i) => (
                <div key={title} style={{ "--i": i * 3 }} className="animate-rise border-t border-line py-4">
                  <dt className="font-bold">{title}</dt>
                  <dd>{about}</dd>
                </div>
              ))}
            </dl>
          </Seen>
          <Link href="/how" transitionTypes={DEEPER} className="inline-flex min-h-11 items-center">
            <span className="link">ดูวิธีใช้ทั้งหมด</span>
          </Link>
        </div>
        <Chat />
      </section>

      <section className="mt-28 grid items-start gap-x-20 gap-y-10 lg:grid-cols-[1fr_1.25fr]">
        <div className="max-w-xl text-lg leading-relaxed">
          <Heading>สิ้นเดือนไม่ต้องรื้อกองบิล</Heading>
          <p className="mt-4">
            เปิดเว็บด้วยบัญชี LINE เดิม เห็นเงินเข้าเงินออกแยกตามหมวด ค้นหารายการเก่าได้ และรายการที่ส่งรูปมาเปิดดูรูปบิลได้
          </p>
          <p className="mt-3">ต้องส่งให้คนทำบัญชี ก็เลือกช่วงวันที่แล้วโหลดเป็น Excel แยกรายรับ รายจ่าย และ VAT มาให้แล้ว</p>
        </div>
        <SampleMonth />
      </section>

      <section className="mt-28 max-w-3xl">
        <Heading>คำถามที่พบบ่อย</Heading>
        <div className="mt-6 border-y-[1.5px] border-ink">
          {QUESTIONS.map(({ question, answer }) => (
            <details key={question} className="group border-b border-line last:border-0">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-lg font-bold transition-colors hover:text-brand [&::-webkit-details-marker]:hidden">
                {question}
                <span aria-hidden="true" className="text-3xl leading-none font-normal text-check transition-[rotate] duration-300 ease-settle group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="pb-5 leading-relaxed">{answer}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mt-28 flex flex-wrap-reverse items-end gap-x-14 gap-y-6">
        <div>
          <Heading className="mb-6">เริ่มจากบิลใบล่าสุดของคุณ</Heading>
          <Start />
        </div>
        <LiveClip pose="send" className="h-44 w-40 sm:h-60 sm:w-54" />
      </section>
    </Turn>
  );
}
