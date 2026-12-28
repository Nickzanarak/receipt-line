import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { sql } from "drizzle-orm";
import { connect } from "../../src/db/client";
import type { Env } from "../../src/lib/env";
import { storageClient } from "../../src/storage/bill-files";
import { openBucket } from "./bucket";
import { type Kind, liveSettings, missingLines, openAppLogin, patiently, readable, rehearsalSettings, siteSettings } from "./settings";

/**
 * Prepares the online test site: `npm run online:setup`, as often as you like.
 * The owner types into .env.online. The result, .env.vercel, goes to Vercel.
 * `npm run live:setup` does the same for the system that customers use, with
 * .env.live and .env.live.vercel, and `npm run rehearse:setup` for an empty
 * project in which bringing back a copy is tried out. Git ignores all of these files, and nothing
 * in them is ever printed.
 */
const words = process.argv.slice(2);
const KIND: Kind = words.includes("live") ? "live" : words.includes("rehearsal") ? "rehearsal" : "test";
const { typedIn: TYPED, result: RESULT, command: COMMAND } = {
  test: { typedIn: ".env.online", result: ".env.vercel", command: "npm run online:setup" },
  live: { typedIn: ".env.live", result: ".env.live.vercel", command: "npm run live:setup" },
  rehearsal: { typedIn: ".env.rehearse", result: ".env.rehearse.vercel", command: "npm run rehearse:setup" },
}[KIND];
// A plain word, because PowerShell and npm keep what begins with "--" to themselves.
const IS_NEW_PASSWORD = words.some((word) => /^(--)?new-password$/.test(word)) || Boolean(process.env.npm_config_new_password);
const HEADING = "# กรอกค่าหลังเครื่องหมาย = แล้วบันทึก ห้ามส่งไฟล์นี้หรือค่าในไฟล์ให้ใคร รวมถึงในแชท\n";

const read = (file: string): Env =>
  existsSync(file) ? (parseEnv(readFileSync(file, "utf8")) as Env) : {};

/** Logs in as the site does. */
async function logIn(address: string) {
  const app = connect(address);
  try {
    const [login] = await app.execute<{ name: string; skips: boolean }>(
      sql`select rolname as name, rolbypassrls or rolsuper as skips from pg_roles where rolname = current_user`,
    );
    return login;
  } finally {
    await app.$client.end();
  }
}

async function main() {
  const isNew = !existsSync(TYPED);
  const written = isNew ? HEADING : readFileSync(TYPED, "utf8");
  const missing = missingLines(written, KIND);
  // Adds names only. What the owner typed stays as it is.
  if (missing) writeFileSync(TYPED, `${written.trimEnd()}\n${missing}`);
  if (isNew) {
    console.log(`สร้างไฟล์ ${TYPED} แล้ว เปิดไฟล์ กรอกค่า บันทึก แล้วสั่งคำสั่งเดิมอีกครั้ง`);
    return;
  }
  if (missing) console.log(`เพิ่มช่องใหม่ท้ายไฟล์ ${TYPED} แล้ว กรอกให้ครบแล้วสั่งคำสั่งเดิมอีกครั้งได้`);
  const typed = read(TYPED);
  const before = read(RESULT);
  const ofTest = read(".env.online");
  if (KIND === "live" && !ofTest.DATABASE_ADMIN_URL) {
    console.log("คำเตือน: ไม่พบไฟล์ .env.online ของระบบทดสอบบนเครื่องนี้ จึงตรวจไม่ได้ว่าค่าซ้ำกับระบบทดสอบไหม");
  }
  const settings = {
    test: () => siteSettings(typed, before),
    live: () => liveSettings(typed, before, ofTest),
    rehearsal: () => rehearsalSettings(typed, before, [ofTest, read(".env.live")]),
  }[KIND]();

  console.log("1/4 สร้างตารางในฐานข้อมูลออนไลน์");
  execFileSync(process.execPath, ["node_modules/drizzle-kit/bin.cjs", "migrate"], {
    env: { ...process.env, DATABASE_ADMIN_URL: typed.DATABASE_ADMIN_URL },
    stdio: ["ignore", "ignore", "inherit"],
  });

  console.log("2/4 ตั้งรหัสผ่านให้ตัวเว็บ");
  // Setting even the same password again shuts the running site out for a moment.
  const works = before.DATABASE_URL ? await logIn(settings.DATABASE_URL).then(() => true, () => false) : false;
  if (!works) {
    const admin = connect(readable(typed.DATABASE_ADMIN_URL ?? ""));
    const replace = Boolean(before.DATABASE_URL) || IS_NEW_PASSWORD;
    await openAppLogin(admin, new URL(settings.DATABASE_URL).password, { replace, command: COMMAND }).finally(() => admin.$client.end());
  }
  const filled = Object.entries(settings).filter(([, value]) => value);
  writeFileSync(RESULT, filled.map(([name, value]) => `${name}=${value}\n`).join(""));

  console.log("3/4 ลองเข้าฐานข้อมูลแบบเดียวกับตัวเว็บ");
  const login = await patiently(() => logIn(settings.DATABASE_URL));
  if (login.name !== "app" || login.skips) throw new Error("ตัวเว็บเข้าด้วยสิทธิ์ที่สูงเกินไป หยุดไว้ก่อน");
  if (settings.SUPABASE_SECRET_KEY) {
    console.log("4/4 เตรียมที่เก็บรูปบิล");
    await openBucket(storageClient({ url: settings.SUPABASE_URL, key: settings.SUPABASE_SECRET_KEY }));
  } else {
    console.log("4/4 ข้ามที่เก็บรูปบิล เพราะยังไม่ได้กรอก SUPABASE_SECRET_KEY");
  }
  console.log(`เรียบร้อย ค่าสำหรับ Vercel อยู่ในไฟล์ ${RESULT}: ${filled.map(([name]) => name).join(", ")}`);
}

main().catch((error: Error & { cause?: Error }) => {
  // Not the whole error: it can hold the statement with the password.
  console.error(`ไม่สำเร็จ: ${error.cause?.message ?? error.message.split("\n")[0].replace(/'[0-9a-f]{20,}'/g, "…")}`);
  process.exitCode = 1;
});
