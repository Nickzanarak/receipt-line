import { readFile } from "node:fs/promises";
import { createLineApi } from "../../src/channels/line/api";
import { lineBot } from "../../src/channels/line/settings";
import { setUpLine } from "./set-up";

/** `npm run line:setup -- https://our-site`, after every change to the menu too. Never prints a secret. */
async function main() {
  const site = process.argv[2] ?? "";
  const { LINE_BOT_CHANNEL_ID, LINE_BOT_CHANNEL_SECRET, NEXT_PUBLIC_LIFF_ID } = process.env;
  const bot = LINE_BOT_CHANNEL_ID && LINE_BOT_CHANNEL_SECRET ? lineBot() : null;
  if (!bot || !NEXT_PUBLIC_LIFF_ID) {
    throw new Error("ใส่ LINE_BOT_CHANNEL_ID, LINE_BOT_CHANNEL_SECRET และ NEXT_PUBLIC_LIFF_ID ในไฟล์ .env.online หรือ .env.live ก่อน");
  }
  const left = await setUpLine(createLineApi(bot), {
    site,
    picture: await readFile("scripts/line/menu.jpg"),
    webAddress: `https://liff.line.me/${NEXT_PUBLIC_LIFF_ID}?next=%2Fapp`,
  });
  // LINE does not tell whether this one is on.
  console.log("ตรวจด้วยตาว่าเปิด Webhook redelivery แล้ว ในแท็บ Messaging API ของ LINE Developers Console (ถ้าปิดไว้ ข้อความจะหายเมื่อเว็บล่ม)");
  if (left.length === 0) return console.log("เรียบร้อย ลองส่งข้อความหาบอทได้เลย");
  console.log(`ตั้งที่อยู่และเมนูแล้ว ยังเหลือ:\n${left.map((line) => `- ${line}`).join("\n")}`);
}

main().catch((error: Error & { status?: number }) => {
  const isLogin = error.message.endsWith("the login");
  console.error(`ไม่สำเร็จ: ${isLogin ? "Channel ID หรือ Channel secret ของบอทไม่ถูกต้อง" : error.message} ${error.status ?? ""}`);
  process.exitCode = 1;
});
