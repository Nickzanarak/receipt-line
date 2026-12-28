import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { SUPABASE_CA } from "../../src/db/supabase-ca";
import type { Env } from "../../src/lib/env";
import { siteFrom, TEST_BOT } from "../../src/site/site";

/** Supabase's session pooler, the only way in for tools that change tables. */
const ADMIN_USER = /^postgres\.([a-z0-9]+)$/;

/** The address with its password encoded, so that / or & in it do not break it. */
export function readable(address: string): string {
  return address.replace(
    /^(postgres(?:ql)?:\/\/[^:/@]+:)(.*)(@[^@/]+\/[^@]*)$/,
    (_, start: string, password: string, end: string) =>
      start + password.replace(/%(?![0-9a-f]{2})|[^\w.~%-]/gi, encodeURIComponent) + end,
  );
}

/** How drizzle-kit logs in: over the internet only to a database that shows Supabase's certificate. */
export function adminLogin(address: string) {
  if (!address) return { url: "" };
  const { hostname, port, username, password, pathname } = new URL(readable(address));
  return {
    host: hostname,
    port: Number(port || 5432),
    user: decodeURIComponent(username),
    password: decodeURIComponent(password),
    database: pathname.slice(1),
    ssl: ["127.0.0.1", "localhost"].includes(hostname) ? false : { ca: SUPABASE_CA, rejectUnauthorized: true },
  };
}

/** Where the running app logs in: as itself, through the transaction pooler. */
export function appAddress(adminAddress: string, password: string): string {
  const address = readable(adminAddress);
  const admin = URL.canParse(address) ? new URL(address) : null;
  const project = admin && ADMIN_USER.exec(admin.username)?.[1];
  const isRight =
    project &&
    admin.hostname.endsWith(".pooler.supabase.com") &&
    admin.port === "5432" &&
    admin.password !== "" &&
    !decodeURIComponent(admin.password).startsWith("[");
  // The address holds a password, so the message never repeats it.
  if (!isRight) {
    throw new Error(
      "DATABASE_ADMIN_URL ในไฟล์ที่กรอกยังไม่ถูกต้อง ใช้ที่อยู่แบบ Session pooler จากปุ่ม Connect ของ Supabase และแทน [YOUR-PASSWORD] (รวมวงเล็บ) ด้วยรหัสผ่านฐานข้อมูล",
    );
  }
  return `postgresql://app.${project}:${password}@${admin.hostname}:6543/postgres`;
}

/** Where the project of this database answers. */
export function projectUrl(adminAddress: string): string {
  const { username } = new URL(readable(adminAddress));
  return `https://${ADMIN_USER.exec(username)?.[1]}.supabase.co`;
}

/** What the owner types, block by block, with where to find it. */
const BLOCKS: [comment: string, names: string[]][] = [
  ["Supabase: ปุ่ม Connect > Session pooler แล้วแทน [YOUR-PASSWORD] ด้วยรหัสผ่านฐานข้อมูล", ["DATABASE_ADMIN_URL"]],
  ["Supabase: Settings > API Keys > Secret keys (ขึ้นต้นด้วย sb_secret_)", ["SUPABASE_SECRET_KEY"]],
  [
    "LINE Developers Console: ช่อง LINE Login (เว้นว่างไว้ก่อนได้)",
    ["LINE_LOGIN_CHANNEL_ID", "LINE_LOGIN_CHANNEL_SECRET", "NEXT_PUBLIC_LIFF_ID"],
  ],
  [
    "LINE Developers Console: ช่อง Messaging API ของบอท แท็บ Basic settings",
    ["LINE_BOT_CHANNEL_ID", "LINE_BOT_CHANNEL_SECRET"],
  ],
  ["OpenAI: คีย์สำหรับอ่านบิลบนเว็บจริง", ["OPENAI_API_KEY"]],
];

/** Only the live system has these. */
const LIVE_BLOCKS: typeof BLOCKS = [
  ["ที่อยู่เว็บจริง ขึ้นต้นด้วย https:// และไม่มีอะไรต่อท้าย", ["SITE_ADDRESS"]],
  ["LINE Official Account Manager: Basic ID ของบอท (ขึ้นต้นด้วย @)", ["LINE_BOT_BASIC_ID"]],
  [
    "Cloudflare R2: ที่เก็บชุดสำรอง ใช้ตอนกู้คืนจากเครื่องนี้ ค่าเดียวกับที่ใส่ใน GitHub",
    ["BACKUP_ENDPOINT", "BACKUP_BUCKET", "BACKUP_KEY_ID", "BACKUP_KEY_SECRET"],
  ],
];

/** Which system a file is for. A rehearsal is an empty project into which a copy is brought back. */
export type Kind = "test" | "live" | "rehearsal";
const BLOCKS_OF: Record<Kind, typeof BLOCKS> = {
  test: BLOCKS,
  live: [...BLOCKS, ...LIVE_BLOCKS],
  rehearsal: [BLOCKS[0], BLOCKS[1], LIVE_BLOCKS[2]],
};
const namesOf = (blocks: typeof BLOCKS) => blocks.flatMap(([, names]) => names);

/** What is missing in the file the owner types into, to be added at its end. */
export function missingLines(file: string, kind: Kind = "test"): string {
  const has = (name: string) => new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`, "m").test(file);
  return BLOCKS_OF[kind].flatMap(([comment, names]) => {
    const missing = names.filter((name) => !has(name));
    return missing.length > 0 ? [`\n# ${comment}\n${missing.map((name) => `${name}=\n`).join("")}`] : [];
  }).join("");
}

/** What Vercel gets. The admin's login is not among it. */
export function siteSettings(typed: Env, before: Env) {
  const running = before.DATABASE_URL ? new URL(before.DATABASE_URL) : null;
  const address = appAddress(typed.DATABASE_ADMIN_URL ?? "", running?.password ?? secret());
  if (running && running.username !== new URL(address).username) {
    throw new Error("ไฟล์ค่าสำหรับ Vercel เป็นของฐานข้อมูลอีกโปรเจกต์ ย้ายไฟล์นั้นไปเก็บที่อื่นก่อน แล้วสั่งใหม่ เพื่อไม่ให้สองระบบใช้รหัสเดียวกัน");
  }
  return {
    DATABASE_URL: address,
    SESSION_SECRET: before.SESSION_SECRET || secret(),
    LINE_LOGIN_CHANNEL_ID: typed.LINE_LOGIN_CHANNEL_ID ?? "",
    LINE_LOGIN_CHANNEL_SECRET: typed.LINE_LOGIN_CHANNEL_SECRET ?? "",
    NEXT_PUBLIC_LIFF_ID: typed.NEXT_PUBLIC_LIFF_ID ?? "",
    LINE_BOT_CHANNEL_ID: typed.LINE_BOT_CHANNEL_ID ?? "",
    LINE_BOT_CHANNEL_SECRET: typed.LINE_BOT_CHANNEL_SECRET ?? "",
    SUPABASE_URL: projectUrl(typed.DATABASE_ADMIN_URL ?? ""),
    SUPABASE_SECRET_KEY: typed.SUPABASE_SECRET_KEY ?? "",
    OPENAI_API_KEY: typed.OPENAI_API_KEY ?? "",
    BILL_MODEL: typed.BILL_MODEL || "gpt-6-luna",
    BILL_EFFORT: typed.BILL_EFFORT || "none",
    CRON_SECRET: before.CRON_SECRET || secret(),
  };
}

/** What Vercel gets for the system that customers use. Shares nothing with the test site. */
export function liveSettings(typed: Env, before: Env, test: Env) {
  const names = namesOf(BLOCKS);
  // Those for the backup come later, see docs/setup-live.md.
  const empty = [...names, "SITE_ADDRESS", "LINE_BOT_BASIC_ID"].filter((name) => !typed[name]);
  if (empty.length > 0) throw new Error(`ยังไม่ได้กรอก: ${empty.join(", ")}`);
  const { address, lineId } = siteFrom(typed);
  if (!lineId?.startsWith("@") || lineId === TEST_BOT) {
    throw new Error("LINE_BOT_BASIC_ID ต้องเป็น Basic ID ของบอทตัวจริง ขึ้นต้นด้วย @");
  }
  // Compared as they are used: a password may be written in two ways.
  const shared = names.filter((name) => typed[name] && readable(typed[name]) === readable(test[name] ?? ""));
  if (shared.length > 0) throw new Error(`ค่าเหล่านี้เหมือนของระบบทดสอบ ต้องใช้ของใหม่: ${shared.join(", ")}`);
  const settings = siteSettings(typed, before);
  // The policy that customers accept says Singapore, and a project cannot move.
  if (!new URL(settings.DATABASE_URL).hostname.includes("ap-southeast-1")) {
    throw new Error("โปรเจกต์ Supabase นี้ไม่ได้อยู่ที่สิงคโปร์ (ap-southeast-1) ย้ายไม่ได้ ต้องสร้างโปรเจกต์ใหม่");
  }
  return { ...settings, SITE_ADDRESS: address ?? "", LINE_BOT_BASIC_ID: lineId };
}

/** For an empty project of its own, so that a rehearsal can touch neither of the others. */
export function rehearsalSettings(typed: Env, before: Env, others: Env[]) {
  const address = readable(typed.DATABASE_ADMIN_URL ?? "");
  const isUsed = others.some(({ DATABASE_ADMIN_URL: other }) => other && URL.canParse(address) && new URL(readable(other)).username === new URL(address).username);
  if (isUsed) throw new Error("DATABASE_ADMIN_URL เป็นของระบบทดสอบหรือระบบจริง การซ้อมต้องใช้โปรเจกต์ Supabase เปล่าที่สร้างใหม่");
  return siteSettings(typed, before);
}

const secret = () => randomBytes(32).toString("hex");

/**
 * Migrations make the login "app" without a password. This gives it one. A site
 * that runs with another password would stop, so replacing one must be meant.
 */
export async function openAppLogin(
  db: { execute: (statement: ReturnType<typeof sql.raw>) => PromiseLike<unknown> },
  password: string,
  { replace = false, command = "npm run online:setup" } = {},
) {
  // ALTER ROLE takes no parameters, so only our own kind of password may pass.
  if (!/^[0-9a-f]+$/.test(password)) throw new Error("unexpected characters in the password");
  if (!replace) {
    await db.execute(
      sql.raw(`do $$ begin
        if exists (select from pg_roles where rolname = 'app' and rolcanlogin) then
          raise exception 'ตัวเว็บมีรหัสผ่านฐานข้อมูลอยู่แล้ว แต่ไม่พบในไฟล์ค่าสำหรับ Vercel บนเครื่องนี้ ถ้าตั้งใหม่ เว็บจะหยุดจนกว่าจะใส่ค่าใหม่ใน Vercel ถ้าตั้งใจ ให้สั่ง ${command} -- new-password';
        end if;
      end $$`),
    );
  }
  await db.execute(sql.raw(`alter role app with login password '${password}'`));
}

/** Supabase's pooler refuses a password for a moment after it was set. */
export async function patiently<T>(run: () => Promise<T>, { times = 6, waitMs = 5_000 } = {}): Promise<T> {
  for (let left = times - 1; ; left--) {
    try {
      return await run();
    } catch (error) {
      if (left <= 0) throw error;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
}
