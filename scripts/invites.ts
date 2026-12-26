import { createInvite } from "@/accounts/invites";
import { connect, DEV_URL } from "@/db/client";
import { readable } from "./online/settings";

/** Prints new invite codes: `npm run invites -- 5`. */
async function main() {
  const amount = Number(process.argv[2] ?? 1);
  if (!Number.isInteger(amount) || amount < 1 || amount > 100) {
    throw new Error("ใส่จำนวนรหัสเป็นตัวเลข 1 ถึง 100 เช่น npm run invites -- 5");
  }
  const url = readable(process.env.DATABASE_ADMIN_URL || DEV_URL);
  const db = connect(url);
  try {
    console.log(`รหัสเชิญสำหรับ${url === DEV_URL ? "ฐานข้อมูลในเครื่องนี้" : "ระบบที่ออนไลน์"}:`);
    for (let i = 0; i < amount; i++) console.log(await createInvite(db));
  } finally {
    await db.$client.end();
  }
}

main().catch((error: { code?: string; message: string }) => {
  const isOff = error.code === "ECONNREFUSED" || (error as { cause?: { code?: string } }).cause?.code === "ECONNREFUSED";
  console.error(isOff ? "ต่อฐานข้อมูลไม่ได้ เปิด npm run db:dev ไว้ก่อน" : error.message);
  process.exitCode = 1;
});
