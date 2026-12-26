import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { sql } from "drizzle-orm";
import { connect } from "../../src/db/client";
import type { Env } from "../../src/lib/env";
import { openAppLogin, readable, siteSettings } from "./settings";

/**
 * Prepares the online test site: `npm run online:setup`, as often as you like.
 * The owner types into .env.online. The result, .env.vercel, goes to Vercel.
 * Git ignores both files, and nothing in them is ever printed.
 */
const TYPED = ".env.online";
const RESULT = ".env.vercel";
const TEMPLATE = `# กรอกค่าหลังเครื่องหมาย = แล้วบันทึก ห้ามส่งไฟล์นี้หรือค่าในไฟล์ให้ใคร รวมถึงในแชท

# Supabase: ปุ่ม Connect > Session pooler แล้วแทน [YOUR-PASSWORD] ด้วยรหัสผ่านฐานข้อมูล
DATABASE_ADMIN_URL=

# LINE Developers Console: ช่อง LINE Login (เว้นว่างไว้ก่อนได้)
LINE_LOGIN_CHANNEL_ID=
LINE_LOGIN_CHANNEL_SECRET=
NEXT_PUBLIC_LIFF_ID=
`;

const read = (file: string): Env =>
  existsSync(file) ? (parseEnv(readFileSync(file, "utf8")) as Env) : {};

async function main() {
  if (!existsSync(TYPED)) {
    writeFileSync(TYPED, TEMPLATE);
    console.log(`สร้างไฟล์ ${TYPED} แล้ว เปิดไฟล์ กรอก DATABASE_ADMIN_URL บันทึก แล้วสั่งคำสั่งเดิมอีกครั้ง`);
    return;
  }
  const typed = read(TYPED);
  const before = read(RESULT);
  const settings = siteSettings(typed, before);

  console.log("1/3 สร้างตารางในฐานข้อมูลออนไลน์");
  execFileSync(process.execPath, ["node_modules/drizzle-kit/bin.cjs", "migrate"], {
    env: { ...process.env, DATABASE_ADMIN_URL: typed.DATABASE_ADMIN_URL },
    stdio: ["ignore", "ignore", "inherit"],
  });

  console.log("2/3 ตั้งรหัสผ่านให้ตัวเว็บ");
  const admin = connect(readable(typed.DATABASE_ADMIN_URL ?? ""));
  const replace = Boolean(before.DATABASE_URL) || process.argv.includes("--new-password");
  await openAppLogin(admin, new URL(settings.DATABASE_URL).password, { replace }).finally(() => admin.$client.end());
  const filled = Object.entries(settings).filter(([, value]) => value);
  writeFileSync(RESULT, filled.map(([name, value]) => `${name}=${value}\n`).join(""));

  console.log("3/3 ลองเข้าฐานข้อมูลแบบเดียวกับตัวเว็บ");
  const app = connect(settings.DATABASE_URL);
  try {
    const [login] = await app.execute<{ name: string; skips: boolean }>(
      sql`select rolname as name, rolbypassrls or rolsuper as skips from pg_roles where rolname = current_user`,
    );
    if (login.name !== "app" || login.skips) throw new Error("ตัวเว็บเข้าด้วยสิทธิ์ที่สูงเกินไป หยุดไว้ก่อน");
  } finally {
    await app.$client.end();
  }
  console.log(`เรียบร้อย ค่าสำหรับ Vercel อยู่ในไฟล์ ${RESULT}: ${filled.map(([name]) => name).join(", ")}`);
}

main().catch((error: Error & { cause?: Error }) => {
  // Not the whole error: it can hold the statement with the password.
  console.error(`ไม่สำเร็จ: ${error.cause?.message ?? error.message.split("\n")[0].replace(/'[0-9a-f]{20,}'/g, "…")}`);
  process.exitCode = 1;
});
