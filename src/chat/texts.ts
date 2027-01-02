import type { Actor } from "@/auth/actor";
import { KEEP_DAYS, MAX_FILE_MB, MAX_PDF_PAGES } from "@/entries/allowance";
import type { NotSaved } from "@/entries/take-bill";
import type { Answer, Button, Mood } from "@/chat/types";
import type { EntryView } from "@/entries/entry";
import type { MonthTotals } from "@/entries/month";
import { DAYS_AHEAD, type Monthly, MOST_MONTHLY } from "@/entries/monthly";
import { dueText } from "@/entries/words";
import { formatBaht } from "@/lib/money";
import { addDays, formatThaiDate, formatThaiMonth, type IsoDate } from "@/lib/thai-date";
import type { MonthClose } from "@/reminders/month-close";

const text = (words: string): Answer => ({ kind: "text", text: words });
const withMood = (mood: Mood, words: string): Answer => ({ kind: "text", text: words, mood });

/** What we say when there is nothing to fill in. */
export const SAY = {
  outOfOrder: text("ระบบขัดข้องชั่วคราว รับข้อความไว้แล้ว เดี๋ยวทำต่อให้อัตโนมัติ"),
  gaveUp: text("ขอโทษด้วย ลองหลายครั้งแล้วยังทำรายการนี้ไม่สำเร็จ ช่วยส่งใหม่อีกครั้ง"),
  billWaits: text("ตอนนี้ระบบอ่านบิลขัดข้อง รับบิลไว้แล้ว จะอ่านให้อัตโนมัติ ไม่ต้องส่งใหม่"),
  how: text("ส่งรูปบิลหรือสลิปมาได้เลย เดี๋ยวจดให้\nหรือพิมพ์เอง เช่น กาแฟ 65"),
  howToNote: text("ยังไม่แน่ใจว่าจะจดอะไร จึงยังไม่ได้บันทึก\nพิมพ์ชื่อรายการแล้วตามด้วยยอด เช่น กาแฟ 65\nถ้าเป็นเงินเข้า ขึ้นต้นด้วยคำว่า ขาย เช่น ขาย เค้ก 90"),
  whatFor: text("ยอดนี้เป็นค่าอะไร\nพิมพ์ชื่อรายการแล้วตามด้วยยอด เช่น กาแฟ 65"),
  inDigits: text("ยังไม่ได้บันทึก ช่วยพิมพ์ยอดเป็นตัวเลขเต็ม เช่น ค่าเช่า 5000"),
  wholeAmount: text("ยังไม่ได้บันทึก ช่วยพิมพ์ยอดรวมทั้งหมดมาเลย เช่น ข้าวกล่อง 150"),
  howToDue: text("ยังไม่ได้บันทึก ช่วยพิมพ์ทีละรายการ และบอกวันครบกำหนดให้ชัด เช่น\nค่าของ 2400 ครบกำหนด 15/1\nค่าของ 2400 ครบกำหนดพรุ่งนี้"),
  howToMonthly: text(
    "ยังไม่ได้ตั้งรายการประจำ ช่วยพิมพ์ทีละรายการ พร้อมยอดและวันที่ของทุกเดือน เช่น\nค่าเช่า 8000 ทุกวันที่ 5\nเงินเดือน 15000 ทุกสิ้นเดือน",
  ),
  tooManyMonthly: text(`ตั้งรายการประจำได้ไม่เกิน ${MOST_MONTHLY} รายการ จึงยังไม่ได้ตั้งเพิ่ม\nยกเลิกรายการที่ไม่ใช้แล้วได้ที่ ตั้งค่า > รายการประจำ บนเว็บ`),
  enoughForToday: text(
    "ตอนนี้ระบบหยุดอ่านบิลชั่วคราว จึงยังไม่ได้บันทึกใบนี้\nลองส่งใหม่พรุ่งนี้ หรือพิมพ์จดเองตอนนี้ได้ เช่น กาแฟ 65",
  ),
  readsNoBills: text("แต่ตอนนี้ระบบหยุดอ่านบิลชั่วคราว ลองส่งบิลพรุ่งนี้ ระหว่างนี้พิมพ์จดเองได้"),
  sendAgain: text("โหลดรูปนี้จาก LINE ไม่ได้ จึงยังไม่ได้บันทึก\nช่วยส่งรูปนี้ใหม่อีกครั้ง"),
  tooMany: text("จดได้ครั้งละไม่เกิน 5 รายการ จึงยังไม่ได้บันทึก\nช่วยแบ่งส่งเป็นหลายข้อความ"),
  tooOften: text("จดได้ไม่เกิน 60 ข้อความต่อชั่วโมง จึงยังไม่ได้บันทึกข้อความนี้\nรอสักครู่แล้วส่งใหม่"),
  howToChange: text(
    "แก้ได้โดยตอบกลับการ์ดของรายการนั้น แล้วพิมพ์สิ่งที่ถูกต้อง เช่น\nยอด 1,248\nวันที่ 24/12\nร้าน เจ๊หมวย\nหมวด อื่นๆ\nครบกำหนด 15/1\nพิมพ์หลายบรรทัดในข้อความเดียวได้ ถ้าจะลบ พิมพ์ว่า ลบ",
  ),
  whichEntry: text("จะแก้หรือลบรายการไหน\nกดค้างที่การ์ดของรายการนั้น เลือก ตอบกลับการ์ด แล้วพิมพ์อีกครั้ง หรือกดปุ่ม แก้ไข บนการ์ด"),
  notFound: text("ไม่พบรายการนี้ อาจถูกลบถาวรไปแล้ว"),
  howToSend: withMood(
    "send",
    `ถ่ายรูปบิลหรือสลิปแล้วส่งในแชทนี้ได้เลย ส่งหลายรูปพร้อมกันก็ได้\n\n• หนึ่งรูปต่อหนึ่งใบ ให้เห็นยอดเงินชัด\n• รับรูปจากอัลบั้ม สลิปธนาคาร และ PDF ไม่เกิน ${MAX_PDF_PAGES} หน้า\n• ไม่มีบิล พิมพ์เองได้ เช่น กาแฟ 65`,
  ),
  help: text(
    `พิมพ์จด: กาแฟ 65\nหลายรายการ: กาแฟ 65 + แท็กซี่ 200\nเงินเข้า: ขาย เค้ก 90\nย้อนหลัง: เมื่อวาน กาแฟ 65\nให้เตือนจ่าย: ค่าของ 2400 ครบกำหนด 15/1\nทุกเดือน: ค่าเช่า 8000 ทุกวันที่ 5\n\nแก้: กดค้างที่การ์ด เลือก ตอบกลับ แล้วพิมพ์ เช่น ยอด 70\nลบ: กดปุ่ม ลบ บนการ์ด กู้คืนได้ใน ${KEEP_DAYS} วัน\n\nดูยอดรวม: พิมพ์ สรุป หรือ สรุปเดือนที่แล้ว\nดูจำนวนบิลที่เหลือ: พิมพ์ โควตา`,
  ),
} satisfies Record<string, Answer>;

/** Why this account may not add, or null when it may. */
export function refusal({ suspended, closesOn }: Actor, webLink: (path: string) => string): Answer | null {
  if (!closesOn && !suspended) return null;
  if (!closesOn) {
    return {
      kind: "text",
      text: "บัญชีนี้ถูกระงับชั่วคราว ยังเปิดดูและดาวน์โหลดข้อมูลบนเว็บได้ แต่เพิ่มรายการไม่ได้\nถ้าคิดว่าเป็นความผิดพลาด ติดต่อเราได้",
      buttons: [{ label: "ติดต่อเรา", url: webLink("/contact"), main: true }],
    };
  }
  return {
    kind: "text",
    text: `บัญชีนี้ปิดแล้ว ข้อมูลทั้งหมดจะถูกลบวันที่ ${formatThaiDate(closesOn)} จึงเพิ่มรายการไม่ได้\nถ้าเปลี่ยนใจ ยกเลิกการลบบนเว็บได้ก่อนวันนั้น`,
    buttons: [{ label: "ยกเลิกการลบ", url: webLink("/app/settings/close"), main: true }],
  };
}

export const welcome = (address: string): Answer => ({
  kind: "text",
  text: "สวัสดี ส่งรูปบิลหรือสลิปมาในแชทนี้ แล้วจะจดรายรับรายจ่ายให้\nเริ่มจากสมัครก่อน ใช้เวลาไม่ถึงนาที",
  mood: "hello",
  buttons: [{ label: "เริ่มใช้งาน", url: address, main: true }],
});

export const welcomeBack = (businessName: string): Answer =>
  withMood("hello", `สวัสดี ${businessName} พร้อมใช้งานแล้ว\nส่งรูปบิลหรือสลิปมาได้เลย หรือพิมพ์เอง เช่น กาแฟ 65`);

/** The month after this day, such as "ม.ค. 2570". */
export const nextMonthName = (today: IsoDate) =>
  formatThaiMonth(addDays(`${today.slice(0, 7)}-01`, 32).slice(0, 7));

export const quotaText = (quota: number, used: number, nextMonth: string): Answer =>
  withMood(
    "carry",
    `เดือนนี้อ่านบิลไปแล้ว ${used} จาก ${quota} ใบ เหลือ ${Math.max(0, quota - used)} ใบ\nเริ่มนับใหม่วันที่ 1 ${nextMonth}\nรายการที่พิมพ์เองไม่นับ`,
  );

/** Follows the bill that reached 80% or the end of the quota. */
export const quotaMark = (quota: number, used: number, nextMonth: string): Answer =>
  used < quota
    ? text(`เดือนนี้อ่านบิลไปแล้ว ${used} จาก ${quota} ใบ เหลือ ${quota - used} ใบ\nเริ่มนับใหม่วันที่ 1 ${nextMonth}`)
    : text(
        `ใบนี้ครบ ${quota} ใบของเดือนนี้พอดี ใบต่อไปจะยังอ่านไม่ได้\nเริ่มใหม่วันที่ 1 ${nextMonth}\nระหว่างนี้พิมพ์จดเองได้ เช่น กาแฟ 65`,
      );

const dollars = (usd: number) => usd.toFixed(2);

/** For the owner of the service, when the AI did not answer several times in a row. */
export const outageAlert = text(
  "⚠️ AI อ่านบิลไม่ได้ 3 ครั้งติดกัน\nบิลที่ลูกค้าส่งจะถูกเก็บไว้แบบยังไม่มียอด\nตรวจยอดเงินและคีย์ที่ OpenAI ก่อน ดูจำนวนได้ที่ ตั้งค่า > เจ้าของระบบ บนเว็บ",
);

/** For the owner of the service. */
export const budgetAlert = (level: 80 | 100, spent: number, budget: number): Answer =>
  text(
    level === 100
      ? `⚠️ ค่า AI วันนี้ถึงเพดานแล้ว (${dollars(spent)} จาก ${dollars(budget)} ดอลลาร์)\nระบบหยุดอ่านบิลของลูกค้าทุกรายถึงเที่ยงคืน ลูกค้ายังพิมพ์จดได้ ส่วนบิลที่ส่งมาช่วงนี้ต้องส่งใหม่\nเพิ่มเพดานได้ที่ ตั้งค่า > เจ้าของระบบ บนเว็บ`
      : `ค่า AI วันนี้เกิน 80% ของเพดานแล้ว (${dollars(spent)} จาก ${dollars(budget)} ดอลลาร์)\nถ้าถึงเพดาน ระบบจะหยุดอ่านบิลถึงเที่ยงคืน\nเพิ่มเพดานได้ที่ ตั้งค่า > เจ้าของระบบ บนเว็บ`,
  );

/** The words and figures of the overview on the web. `address` opens it at this month. */
export function monthText(month: string, totals: MonthTotals, address: string, more: Button[] = []): Answer {
  const { income, expense, net, toCheck, unpaid } = totals;
  const lines = [
    `สรุป ${formatThaiMonth(month)}`,
    `เงินเข้า ฿${formatBaht(income)}`,
    `เงินออก ฿${formatBaht(expense)}`,
    `คงเหลือ ${signed(net)}`,
    toCheck > 0 && `ต้องตรวจ ${toCheck} รายการ`,
    unpaid > 0 && `ยังไม่จ่าย ${unpaid} รายการ (ไม่รวมในยอด)`,
  ];
  return {
    kind: "text",
    mood: "sum",
    text: lines.filter(Boolean).join("\n"),
    buttons: [{ label: "ดูบนเว็บ", url: address, main: true }, ...more],
  };
}

const signed = (amount: number) => `${amount < 0 ? "-" : ""}฿${formatBaht(Math.abs(amount))}`;

/** What we write by ourselves when a month is over. */
export function monthClosed({ month, totals, before, unusual }: MonthClose, address: string, settings: string): Answer {
  const { income, expense, net, toCheck, unpaid } = totals;
  const compared = (now: number, then: number | undefined) => {
    if (then === undefined || now === then) return "";
    return ` (${now > then ? "มากกว่า" : "น้อยกว่า"}เดือนก่อน ฿${formatBaht(Math.abs(now - then))})`;
  };
  const lines = [
    `ปิดเดือน ${formatThaiMonth(month)}`,
    `เงินเข้า ฿${formatBaht(income)}${compared(income, before?.income)}`,
    `เงินออก ฿${formatBaht(expense)}${compared(expense, before?.expense)}`,
    `คงเหลือ ${signed(net)}`,
    ...unusual.map(({ name, total, usual }) => `⚠ ${name} ฿${formatBaht(total)} มากกว่าปกติ (ปกติเดือนละราว ฿${Math.round(usual / 100).toLocaleString("en")})`),
    toCheck > 0 && `ต้องตรวจ ${toCheck} รายการ`,
    unpaid > 0 && `ยังไม่จ่าย ${unpaid} รายการ (ไม่รวมในยอด)`,
  ];
  return {
    kind: "text",
    mood: "sum",
    text: lines.filter(Boolean).join("\n"),
    buttons: [
      { label: "ดูบนเว็บ", url: address, main: true },
      { label: "ตั้งค่าเตือน", url: settings },
    ],
  };
}

const MOST_LINES = 10;
/** When there are more than fit as cards. `address` shows all of them. */
export const dueList = (entries: EntryView[], today: IsoDate, address: string, settings: string): Answer => ({
  kind: "text",
  mood: "check",
  text: [
    `มี ${entries.length} รายการใกล้หรือเลยกำหนด`,
    ...entries.slice(0, MOST_LINES).map((entry) => {
      const amount = entry.total === null ? "ยังไม่มียอด" : `฿${formatBaht(entry.total)}`;
      return `• ${(entry.vendorName ?? entry.description).slice(0, 40)} ${amount} ${dueText(entry, today)}`;
    }),
    ...(entries.length > MOST_LINES ? [`และอีก ${entries.length - MOST_LINES} รายการ`] : []),
  ].join("\n"),
  buttons: [
    { label: "ดูทั้งหมด", url: address, main: true },
    { label: "ตั้งค่าเตือน", url: settings },
  ],
});

/** "ทุกวันที่ 5". */
export const everyMonth = (day: number): string => (day === 31 ? "ทุกสิ้นเดือน" : `ทุกวันที่ ${day}`);

/** `address` shows all of them. */
export const monthlyAdded = ({ id, direction, description, total, day, nextDate }: Monthly, isMade: boolean, address: string): Answer => ({
  kind: "text",
  text: [
    "🔁 ตั้งรายการประจำแล้ว",
    `${description} ฿${formatBaht(total)} ${everyMonth(day)}`,
    isMade ? `จดของรอบนี้ให้แล้ว รอบถัดไป ${formatThaiDate(nextDate)}` : `ครั้งแรก ${formatThaiDate(nextDate)}`,
    `ระบบจดให้ล่วงหน้า ${DAYS_AHEAD} วัน พอ${direction === "income" ? "ได้เงิน" : "จ่าย"}แล้วค่อยกดยืนยัน จึงจะนับในยอด`,
  ].join("\n"),
  buttons: [
    { label: "ดูทั้งหมด", url: address, main: true },
    { label: "ยกเลิก", action: `end-monthly:${id}` },
  ],
});

/** `name` is null when it was ended before. */
export const monthlyEnded = (name: string | null): Answer =>
  text(name ? `ยกเลิกรายการประจำ ${name} แล้ว\nรายการที่จดไว้แล้วยังอยู่` : "รายการประจำนี้ถูกยกเลิกไปแล้ว");

export const askAmount = (name: string): Answer =>
  text(`${name} ยอดเท่าไร\nพิมพ์ชื่อรายการแล้วตามด้วยยอด เช่น กาแฟ 65`);

export const noSuchCategory = (names: string[]): Answer =>
  text(`ไม่มีหมวดนี้ จึงยังไม่ได้แก้ หมวดที่มีคือ\n${names.join("\n")}`);

/** `month` is the one in which bills are read again, such as "ม.ค. 2570". */
export const quotaUsedUp = (quota: number, month: string): Answer =>
  text(
    `เดือนนี้อ่านบิลครบ ${quota} ใบแล้ว จึงไม่ได้บันทึกใบนี้\nเริ่มใหม่วันที่ 1 ${month}\nระหว่างนี้พิมพ์จดเองได้ เช่น กาแฟ 65`,
  );

export const tooManyUseless = (count: number): Answer =>
  text(
    `วันนี้มีรูปที่อ่านแล้วบันทึกไม่ได้ครบ ${count} รูป จึงหยุดอ่านรูปถึงเที่ยงคืน\nระหว่างนี้พิมพ์จดเองได้ เช่น กาแฟ 65`,
  );

/** Why nothing was saved, and what to do about it. */
export const NOT_SAVED: Record<NotSaved, Answer> = {
  not_financial: text("รูปนี้ไม่ใช่บิลหรือสลิป จึงไม่ได้บันทึก\nถ้าอยากจดเอง พิมพ์ได้เลย เช่น กาแฟ 65"),
  multiple_documents: text("เห็นบิลหลายใบในรูปเดียว จึงยังไม่ได้บันทึก\nช่วยถ่ายแยกทีละใบแล้วส่งใหม่"),
  too_large: text(`รูปหรือไฟล์นี้ใหญ่เกินไป รับได้ไม่เกิน ${MAX_FILE_MB} MB\nลองถ่ายใหม่หรือส่งรูปที่เล็กลง`),
  unsupported_type: text("รับเฉพาะรูป (JPG, PNG, WebP, HEIC) และ PDF\nลองถ่ายรูปบิลส่งมาแทน"),
  unreadable_file: text("เปิดไฟล์นี้ไม่ได้ ไฟล์อาจเสีย\nลองส่งใหม่ หรือถ่ายรูปบิลส่งมาแทน"),
  pdf_too_long: text(`PDF นี้ยาวเกิน ${MAX_PDF_PAGES} หน้า\nช่วยส่งเฉพาะหน้าที่เป็นบิล`),
  pdf_encrypted: text("PDF นี้ล็อกหรือมีรหัสผ่าน จึงอ่านไม่ได้\nช่วยส่งไฟล์ที่ไม่ล็อก หรือถ่ายรูปหน้าจอส่งมาแทน"),
};

/** `address` signs somebody up, and logs in whoever has done so. */
export const inviteToSignUp = (address: string): Answer => ({
  kind: "text",
  text: "ยังไม่ได้สมัครใช้งาน จึงยังไม่ได้จดรายการนี้\nกดปุ่มเพื่อสมัคร แล้วส่งบิลได้เลย",
  buttons: [{ label: "เริ่มใช้งาน", url: address, main: true }],
});
