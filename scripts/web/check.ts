import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { type Browser, type Page, chromium } from "playwright-core";
import sharp from "sharp";
import { DEFAULT_CATEGORIES } from "@/accounts/default-categories";
import { sessionCookie } from "@/auth/session";
import { monthText } from "@/chat/texts";
import * as schema from "@/db/schema";
import { withScope } from "@/db/scope";
import { monthTotals } from "@/entries/month";
import { addDays, todayInBangkok } from "@/lib/thai-date";
import { folderFiles } from "@/storage/bill-files";
import { addBusiness, addTransaction, createTestDb } from "../../tests/helpers/db";
import { serve } from "../db/serve";

// Opens every page of the web app as a phone and as a computer, with invented
// entries in a database of its own, and leaves pictures of them in private/.

const DB_PORT = 54341;
const WEB_PORT = 3106;
const SITE = `http://localhost:${WEB_PORT}`;
const PICTURES = "private/web-check";
const FILES = "private/dev-files";
const SIZES = { phone: { width: 360, height: 740 }, computer: { width: 1280, height: 800 } };

async function main() {
  // The site signs with the secret for this computer, so we have to as well.
  Object.assign(process.env, { NODE_ENV: "development", SESSION_SECRET: "" });
  const db = await createTestDb();
  const { shop, empty, closed, busy, owner, one, bill, inChat } = await fill(db);
  const database = await serve(db.$client, DB_PORT);
  const site = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(WEB_PORT)], {
    env: {
      ...process.env,
      NODE_ENV: "development",
      DATABASE_URL: `postgres://postgres@127.0.0.1:${DB_PORT}/postgres`,
      // Never the real ones.
      SUPABASE_URL: "",
      SUPABASE_SECRET_KEY: "",
      SESSION_SECRET: "",
      // Without an AI: bills cost nothing here, and are saved without an amount.
      BILL_MODEL: "",
      OPENAI_API_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  for (const stream of [site.stdout, site.stderr]) stream.on("data", (text) => (log += text));

  const problems: string[] = [];
  const browser = await chromium
    .launch({ channel: "msedge" })
    .catch(() => chromium.launch({ channel: "chrome" }));
  try {
    for (let i = 0; i < 60 && !log.includes("Ready"); i++) await new Promise((go) => setTimeout(go, 500));
    await rm(PICTURES, { recursive: true, force: true });
    await mkdir(PICTURES, { recursive: true });

    const pages: { name: string; path: string; userId?: string }[] = [
      { name: "site-front", path: "/" },
      { name: "site-how", path: "/how" },
      { name: "site-contact", path: "/contact" },
      { name: "site-privacy", path: "/privacy" },
      { name: "site-terms", path: "/terms" },
      { name: "login", path: "/login" },
      { name: "home", path: "/app", userId: shop.userId },
      { name: "home-older", path: "/app?month=2026-05", userId: shop.userId },
      { name: "home-new", path: "/app", userId: empty.userId },
      { name: "entries", path: "/app/entries", userId: shop.userId },
      { name: "search", path: "/app/entries?month=all&q=ผัก&in=expense", userId: shop.userId },
      { name: "to-check", path: "/app/entries?month=all&status=check", userId: shop.userId },
      { name: "nothing-found", path: "/app/entries?q=ไม่มีแน่นอน", userId: shop.userId },
      { name: "empty-month", path: "/app/entries?month=2020-01", userId: shop.userId },
      { name: "entry-photo", path: `/app/entries/${one.photo}`, userId: shop.userId },
      { name: "entry-foreign", path: `/app/entries/${one.foreign}`, userId: shop.userId },
      { name: "entry-typed", path: `/app/entries/${one.typed}?back=month%3Dall`, userId: shop.userId },
      { name: "entry-tax", path: `/app/entries/${one.tax}`, userId: shop.userId },
      { name: "entry-pdf", path: `/app/entries/${one.pdf}`, userId: shop.userId },
      { name: "entry-deleted", path: `/app/entries/${one.deleted}`, userId: shop.userId },
      { name: "entry-of-nobody", path: `/app/entries/${crypto.randomUUID()}`, userId: shop.userId },
      { name: "add", path: "/app/entries/new", userId: shop.userId },
      { name: "download", path: "/app/entries/download", userId: shop.userId },
      { name: "download-older", path: "/app/entries/download?month=2026-05", userId: shop.userId },
      { name: "settings", path: "/app/settings", userId: shop.userId },
      { name: "categories", path: "/app/settings/categories", userId: shop.userId },
      { name: "business", path: "/app/settings/business", userId: shop.userId },
      { name: "monthly", path: "/app/settings/monthly", userId: shop.userId },
      { name: "monthly-empty", path: "/app/settings/monthly", userId: empty.userId },
      { name: "reminders", path: "/app/settings/reminders", userId: shop.userId },
      { name: "entry-due", path: `/app/entries/${one.due}`, userId: shop.userId },
      { name: "everything", path: "/app/settings/everything", userId: shop.userId },
      { name: "everything-empty", path: "/app/settings/everything", userId: empty.userId },
      { name: "close", path: "/app/settings/close", userId: shop.userId },
      { name: "closed", path: "/app/settings/close", userId: closed.userId },
      { name: "closed-add", path: "/app/entries/new", userId: closed.userId },
      { name: "trash", path: "/app/trash", userId: shop.userId },
      { name: "trash-empty", path: "/app/trash", userId: empty.userId },
      { name: "owner", path: "/app/owner", userId: owner.userId },
      { name: "owner-invites", path: "/app/owner/invites", userId: owner.userId },
      { name: "owner-customer", path: `/app/owner/customers/${empty.businessId}`, userId: owner.userId },
      { name: "owner-settings", path: "/app/settings", userId: owner.userId },
      { name: "not-the-owner", path: "/app/owner", userId: shop.userId },
      { name: "nowhere", path: "/app/nowhere", userId: shop.userId },
      { name: "new-customer", path: "/app/entries", userId: empty.userId },
    ];
    // Both at the same time. Only the phone changes anything, after it has seen every page.
    const visit = async ([size, viewport]: [string, { width: number; height: number }]) => {
      // The computer belongs to somebody who has asked for less motion.
      const page = await browser.newPage({ viewport, reducedMotion: size === "computer" ? "reduce" : "no-preference" });
      page.on("console", (message) => {
        if (message.type() === "error" && !page.url().endsWith("/nowhere")) problems.push(`${page.url()} (${size}): ${message.text()}`);
      });
      page.on("pageerror", (error) => problems.push(`${page.url()} (${size}): ${error.message}`));
      for (const { name, path, userId } of pages) {
        await page.context().clearCookies();
        if (userId) {
          const { name: cookie, value } = await sessionCookie({ userId });
          await page.context().addCookies([{ name: cookie, value, url: SITE, httpOnly: true }]);
        }
        await page.goto(SITE + path, { waitUntil: "networkidle" });
        problems.push(...(await problemsOf(page)).map((problem) => `${name} (${size}): ${problem}`));
        problems.push(...(await settle(page)).map((problem) => `${name} (${size}): ${problem}`));
        await page.screenshot({ path: `${PICTURES}/${name}-${size}.png`, fullPage: /^(site-|entry-|add|home|categories|monthly|reminders|download|business|everything|close|owner)/.test(name) });
      }
      if (size === "phone") {
        problems.push(...(await walkThroughList(page, shop.userId, inChat)));
        problems.push(...(await correctEntry(page, shop.userId, one.tax)));
        problems.push(...(await addEntries(page, shop.userId, bill)));
        problems.push(...(await setMonthly(page)));
        problems.push(...(await changeCategories(page)));
        problems.push(...(await downloadExcel(page)));
        problems.push(...(await downloadEverything(page)));
        problems.push(...(await changeBusinessAndClose(page, empty.userId)));
      }
      await page.close();
      if (size === "computer") problems.push(...(await runService(browser, owner.userId, shop.userId)));
    };
    const interrupted = async () => {
      const page = await browser.newPage({ viewport: SIZES.phone });
      page.on("pageerror", (error) => problems.push(`${page.url()} (interrupted): ${error.message}`));
      page.setDefaultTimeout(8000);
      // The first page has to be built while the others are, too.
      page.setDefaultNavigationTimeout(30_000);
      problems.push(...(await goWrong(page, busy.userId, busy.entryId).catch((error: Error) => [`interrupted, at ${page.url()}: ${error.message.replace(/\s+/g, " ").slice(0, 300)}`])));
      await page.close();
    };
    // `npm run web:check -- interrupted` for only that part.
    await Promise.all([...(process.argv.includes("interrupted") ? [] : Object.entries(SIZES).map(visit)), interrupted()]);
  } finally {
    await browser.close();
    if (process.platform === "win32") {
      execFileSync("taskkill", ["/T", "/F", "/PID", String(site.pid)], { stdio: "ignore" });
    } else site.kill();
    await database.stop();
    // Its name is that of the invented shop, so nothing else is in there.
    await rm(`${FILES}/${shop.businessId}`, { recursive: true, force: true });
  }
  problems.push(...log.split("\n").filter((line) => /⨯|Error:/.test(line)));
  // The first line says what is wrong, the others only where React was.
  for (const problem of new Set(problems.map((text) => text.split("\n")[0]))) console.error(`✗ ${problem}`);
  console.log(problems.length === 0 ? "ทุกหน้าผ่าน" : "มีหน้าที่ไม่ผ่าน");
  console.log(`ดูรูปได้ที่ ${PICTURES}`);
  process.exit(problems.length === 0 ? 0 : 1);
}

const problemsOf = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    const { scrollWidth, clientWidth } = document.documentElement;
    if (scrollWidth > clientWidth) found.push(`scrolls sideways (${scrollWidth} > ${clientWidth})`);
    // The page before this one stays in the document, hidden.
    if ([...document.querySelectorAll("h1")].filter((title) => title.checkVisibility()).length !== 1) found.push("does not have exactly one <h1>");
    for (const element of document.querySelectorAll("header a, footer a, main summary, main a, main button, main select, main input:not([type=radio], [type=file]), main label:has([type=radio], [type=file]), nav a")) {
      // As it is laid out: on its way it can be a little smaller.
      const { offsetWidth: width, offsetHeight: height } = element as HTMLElement;
      const isInText = element.matches("p a, label a");
      if (width > 0 && height < 44 && !isInText) {
        found.push(`"${element.textContent || element.getAttribute("name")}" is ${height} px high`);
      }
    }
    for (const image of document.images) {
      if (image.complete && image.naturalWidth === 0) found.push(`no picture at ${image.src}`);
    }
    return found;
  });

/** Scrolls down and up again, and waits for the motion to end. Then everything has to be there. */
const settle = (page: Page) =>
  page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.7) {
      scrollTo({ top: y, behavior: "instant" });
      await new Promise((go) => setTimeout(go, 30));
    }
    scrollTo({ top: 0, behavior: "instant" });
    await new Promise((go) => setTimeout(go, 30));
    // Faster than anybody could watch it. What never ends is left alone.
    for (const motion of document.getAnimations()) if (motion.effect?.getComputedTiming().endTime !== Infinity) motion.finish();
    await new Promise((go) => setTimeout(go, 30));
    return [...document.querySelectorAll("main *")]
      .filter((element) => element.checkVisibility() && element.textContent?.trim() && !element.closest("details:not([open])"))
      .filter((element) => Number(getComputedStyle(element).opacity) < 0.5 && !element.matches(":disabled"))
      .map((element) => `"${element.textContent!.trim().slice(0, 40)}" cannot be seen`);
  });

/** What a person does with the list. */
async function walkThroughList(page: Page, userId: string, inChat: string): Promise<string[]> {
  const problems: string[] = [];
  const expectAddress = async (what: string, wanted: RegExp) => {
    await page.waitForURL(wanted, { timeout: 5000 }).catch(() => problems.push(`${what}: is at ${page.url()}`));
  };
  const { name, value } = await sessionCookie({ userId });
  await page.context().addCookies([{ name, value, url: SITE, httpOnly: true }]);
  // Both pages must say the same.
  const amount = async (label: string) =>
    // On the overview the digits roll. What a screen reader says comes first.
    (await page.locator("main dl > div", { has: page.getByText(label, { exact: true }) }).locator("dd").innerText()).trim().split("\n")[0];
  const sums = async (path: string) => {
    await page.goto(SITE + path, { waitUntil: "networkidle" });
    return [await amount("เงินเข้า"), await amount("เงินออก")].join(" / ");
  };
  const [overview, list] = [await sums("/app"), await sums("/app/entries")];
  if (overview !== list || !/[1-9]/.test(list)) problems.push(`the overview says ${overview} and the list ${list}`);
  const [came, went] = overview.split(" / ");
  if (!inChat.includes(`เงินเข้า ฿${came}\n`) || !inChat.includes(`เงินออก ฿${went}\n`)) problems.push(`the overview says ${overview} and the chat ${inChat}`);
  await page.goto(`${SITE}/app`, { waitUntil: "networkidle" });
  await page.locator("section", { hasText: "จ่ายไปกับอะไร" }).getByRole("link", { name: /ค่าเช่า/ }).click();
  await expectAddress("a category of the overview", /entries\?month=[\d-]+&in=expense&cat=/);
  await page.goto(`${SITE}/app/entries?month=all`, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "แสดงเพิ่ม" }).click();
  await expectAddress("show more", /n=100/);
  await page.getByLabel("หมวด").selectOption({ label: "ค่าเช่า" });
  await expectAddress("choosing a category", /cat=[0-9a-f-]{36}/);
  await page.getByRole("link", { name: "รายรับ", exact: true }).click();
  await expectAddress("choosing income", /in=income(?!.*cat=)/);
  await page.getByRole("searchbox").fill("ขายหน้าร้าน");
  await page.keyboard.press("Enter");
  await expectAddress("searching", /q=/);
  await page.getByText("เงินเข้า").waitFor();
  // Coming from a link in the chat without being logged in.
  await page.context().clearCookies();
  await page.goto(`${SITE}/app/entries?month=2026-05`);
  await expectAddress("a visitor", /\/login\?next=%2Fapp%2Fentries%3Fmonth%3D2026-05/);
  return problems;
}

/** Corrects a bill, sees the warning about its sum, confirms, deletes and takes that back. */
async function correctEntry(page: Page, userId: string, id: string): Promise<string[]> {
  const problems: string[] = [];
  const expectText = async (text: string) => {
    await page.getByText(text).first().waitFor({ timeout: 8000 }).catch(() => problems.push(`correcting: no "${text}"`));
  };
  const { name, value } = await sessionCookie({ userId });
  await page.context().addCookies([{ name, value, url: SITE, httpOnly: true }]);
  await page.goto(`${SITE}/app/entries/${id}`, { waitUntil: "networkidle" });
  await page.getByLabel("ยอดชำระ").fill("สองร้อย");
  await page.getByRole("button", { name: "บันทึก" }).click();
  await expectText("ใส่เป็นตัวเลข");
  await page.getByLabel("ยอดชำระ").fill("1284");
  await page.getByLabel("VAT").fill("48");
  await page.getByRole("button", { name: "บันทึก" }).click();
  await expectText("บันทึกแล้ว");
  await expectText("บวกแล้วต่างจากยอดชำระ 36.00 บาท");
  if ((await page.getByLabel("ยอดชำระ").inputValue()) !== "1,284.00") problems.push("correcting: the amount is not shown as saved");
  await page.screenshot({ path: `${PICTURES}/entry-corrected-phone.png`, fullPage: true });
  await page.getByText("รายรับ", { exact: true }).click();
  if ((await page.getByLabel("หมวด").locator("option", { hasText: "ขายสินค้า" }).count()) !== 1) problems.push("correcting: no categories of income");
  await page.getByText("รายจ่าย", { exact: true }).click();
  await page.getByRole("button", { name: "ถูกต้องแล้ว" }).click();
  await expectText("ไม่มีอะไรต้องตรวจ");
  await page.getByRole("button", { name: "ลบรายการนี้" }).click();
  await expectText("เลิกทำ");
  await page.screenshot({ path: `${PICTURES}/entries-deleted-phone.png` });
  await page.getByRole("button", { name: "เลิกทำ" }).click();
  await page.waitForURL((url) => !url.search.includes("deleted"), { timeout: 8000 }).catch(() => problems.push("undo: still at the old address"));
  await expectText("เมฆขาวซัพพลาย");
  return problems;
}

/** Sends three files at once, one of them sent before and one that is no bill, then types an entry. */
async function addEntries(page: Page, userId: string, known: Uint8Array): Promise<string[]> {
  const problems: string[] = [];
  const expectText = async (text: string) => {
    await page.getByText(text).first().waitFor({ timeout: 15_000 }).catch(() => problems.push(`adding: no "${text}"`));
  };
  const { name, value } = await sessionCookie({ userId });
  await page.context().addCookies([{ name, value, url: SITE, httpOnly: true }]);
  await page.goto(`${SITE}/app/entries/new`, { waitUntil: "networkidle" });
  const fresh = await sharp({ create: { width: 300, height: 400, channels: 3, background: "#eee" } }).png().toBuffer();
  await page.getByLabel("เลือกรูปหรือไฟล์").setInputFiles([
    { name: "ส่งแล้วเมื่อวาน.jpg", mimeType: "image/jpeg", buffer: Buffer.from(known) },
    { name: "IMG_2041 รูปที่ชื่อยาวมากจนไม่พอในหนึ่งบรรทัดของโทรศัพท์.png", mimeType: "image/png", buffer: fresh },
    { name: "เสีย.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a picture") },
  ]);
  await expectText("รับเฉพาะรูป");
  await expectText("บันทึกไว้แล้ว จึงไม่ได้บันทึกซ้ำ");
  await expectText("ใส่ยอด");
  problems.push(...(await problemsOf(page)).map((problem) => `adding: ${problem}`));
  await page.screenshot({ path: `${PICTURES}/add-sent-phone.png`, fullPage: true });
  await page.getByRole("button", { name: "บันทึกเพิ่มอีกรายการ" }).click();
  await page.getByRole("button", { name: "บันทึกเพิ่มอีกรายการ" }).waitFor({ state: "detached", timeout: 8000 }).catch(() => problems.push("adding: the second one is not kept"));

  const save = page.getByRole("button", { name: "บันทึก", exact: true });
  await save.click();
  await expectText("ใส่ยอดเงิน");
  await page.getByLabel("ยอดชำระ").fill("65");
  await page.getByLabel("รายละเอียด", { exact: true }).fill("กาแฟเย็น");
  await save.click();
  await expectText("บันทึก “กาแฟเย็น” แล้ว");
  await page.screenshot({ path: `${PICTURES}/entries-added-phone.png` });
  return problems;
}

/** What the owner of the service does on the phone, and what a customer finds at the same address. */
async function runService(browser: Browser, userId: string, customerId: string): Promise<string[]> {
  const problems: string[] = [];
  const page = await browser.newPage({ viewport: SIZES.phone });
  page.on("pageerror", (error) => problems.push(`${page.url()} (owner): ${error.message}`));
  const see = async (text: string | RegExp, state: "visible" | "hidden" = "visible") => {
    await page.getByText(text).filter({ visible: true }).first().waitFor({ state, timeout: 8000 }).catch(() => problems.push(`owner: "${text}" is not ${state}`));
  };
  const logIn = async (id: string) => {
    const { name, value } = await sessionCookie({ userId: id });
    await page.context().addCookies([{ name, value, url: SITE, httpOnly: true }]);
  };
  await logIn(userId);
  await page.goto(`${SITE}/app/settings`, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: /เจ้าของระบบ/ }).click();
  await see("ใกล้ถึงเพดานแล้ว");
  const text = await page.locator("main").innerText();
  for (const secret of ["เจ๊หมวยผักสด", "ความลับในข้อความ"]) if (text.includes(secret)) problems.push(`owner: sees ${secret}`);
  const budget = page.getByLabel("เพดานต่อวัน");
  const save = page.getByRole("button", { name: "บันทึก" });
  await budget.fill("มาก");
  await save.click();
  await see("ใส่เป็นดอลลาร์");
  await budget.fill("2.5");
  await save.click();
  await see("บันทึกแล้ว");
  await see("$2.50");
  await see("ใกล้ถึงเพดานแล้ว", "hidden");

  await page.getByRole("link", { name: /ร้านที่เพิ่งสมัครวันนี้/ }).click();
  await page.waitForURL(/customers/);
  await page.getByLabel("โควตาต่อเดือน").fill("300");
  await page.getByRole("button", { name: "บันทึก" }).filter({ visible: true }).click();
  await see("0 จาก 300 ใบ");
  await page.getByRole("button", { name: "ระงับบัญชีนี้" }).click();
  await page.screenshot({ path: `${PICTURES}/owner-suspending-phone.png`, fullPage: true });
  await page.getByRole("button", { name: "ไม่ระงับ" }).click();

  await page.goto(`${SITE}/app/owner/invites`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "ออกรหัสให้ คุณสมชาย" }).click();
  await page.getByRole("button", { name: /^ยกเลิกรหัส/ }).first().waitFor({ timeout: 8000 }).catch(() => problems.push("owner: no code for whoever waits"));
  await page.getByRole("button", { name: "ออกรหัสใหม่" }).click();
  const codes = page.getByRole("button", { name: /^ยกเลิกรหัส/ });
  await codes.nth(1).waitFor({ timeout: 8000 }).catch(() => problems.push("owner: no new code"));
  problems.push(...(await problemsOf(page)).map((problem) => `owner: ${problem}`));
  await page.screenshot({ path: `${PICTURES}/owner-codes-phone.png`, fullPage: true });
  await codes.nth(1).click();
  await codes.nth(1).waitFor({ state: "detached", timeout: 8000 }).catch(() => problems.push("owner: the code is still there"));

  await page.context().clearCookies();
  await logIn(customerId);
  for (const path of ["/app/owner", "/app/owner/invites", "/app/owner/customers/x"]) {
    await page.goto(SITE + path, { waitUntil: "networkidle" });
    await see("ไม่พบหน้านี้");
    // Nor in the parts of the page that nobody sees. Its name in the tab is no secret.
    const seen = (await page.content()).match(/คุณสมชาย|worker_died|ร้านที่เพิ่งสมัคร|.{20}\$\d+\.\d\d/);
    if (seen) problems.push(`owner: a customer sees "${seen[0]}" at ${path}`);
  }
  await page.goto(`${SITE}/app/settings`, { waitUntil: "networkidle" });
  if (await page.getByRole("link", { name: /เจ้าของระบบ/ }).count()) problems.push("owner: a customer sees the link");
  await page.close();
  return problems;
}

/** Everyday use where something typed could be lost: twice in a row, without a connection, after the login has ended. */
async function goWrong(page: Page, userId: string, entryId: string): Promise<string[]> {
  const problems: string[] = [];
  const see = async (what: string, text: string | RegExp, state: "visible" | "hidden" = "visible") => {
    await page.getByText(text).filter({ visible: true }).first().waitFor({ state, timeout: 12_000 }).catch(() => problems.push(`${what}: "${text}" is not ${state}`));
  };
  const expectValue = async (what: string, wanted: string) => {
    const value = await amount.inputValue().catch(() => "no field");
    if (value !== wanted) problems.push(`${what}: the amount is "${value}" and not "${wanted}"`);
  };
  const amount = page.getByRole("textbox", { name: "ยอดชำระ" });
  const save = page.getByRole("button", { name: "บันทึก", exact: true });
  const logIn = async () => {
    const { name, value } = await sessionCookie({ userId });
    await page.context().addCookies([{ name, value, url: SITE, httpOnly: true }]);
  };
  const cutOff = (isCut: boolean) =>
    isCut ? page.route("**/*", (route) => (route.request().method() === "POST" ? route.abort() : route.continue())) : page.unroute("**/*");
  const type = async (total: string, what: string) => {
    await amount.fill(total);
    await page.getByRole("textbox", { name: "รายละเอียด" }).fill(what);
    await save.click();
  };

  await logIn();
  await page.goto(`${SITE}/app/entries/new`, { waitUntil: "networkidle" });
  await type("65", "รายการหนึ่ง");
  await see("two in a row", "บันทึก “รายการหนึ่ง” แล้ว");
  await page.getByRole("link", { name: "เพิ่มอีก" }).click();
  await amount.waitFor();
  await expectValue("two in a row", "");
  await type("120", "รายการสอง");
  await see("two in a row", "บันทึก “รายการสอง” แล้ว");

  await page.getByRole("link", { name: "เพิ่ม", exact: true }).click();
  await amount.waitFor();
  await cutOff(true);
  await type("77", "รายการสาม");
  await see("no connection", /ตรวจอินเทอร์เน็ต/);
  await expectValue("no connection", "77");
  await cutOff(false);
  await page.context().clearCookies();
  await save.click().catch(() => {});
  await see("a login that ended", "เข้าสู่ระบบใหม่");
  await expectValue("a login that ended", "77");
  await page.screenshot({ path: `${PICTURES}/add-login-ended-phone.png`, fullPage: true });
  await logIn();
  await save.click().catch(() => {});
  await see("a login that ended", "บันทึก “รายการสาม” แล้ว");

  const entry = `${SITE}/app/entries/${entryId}`;
  await page.goto(entry, { waitUntil: "networkidle" });
  await amount.fill("999");
  await see("not saved", "ยังไม่ได้บันทึก");
  await page.getByRole("link", { name: "รายการ" }).first().click();
  await page.waitForURL(/\/app\/entries(\?|$)/);
  await page.goBack();
  await see("coming back", /แก้ไว้แต่ยังไม่ได้บันทึก/);
  await expectValue("coming back", "999");
  await page.screenshot({ path: `${PICTURES}/entry-not-saved-phone.png`, fullPage: true });
  await cutOff(true);
  await save.click();
  await see("correcting without a connection", /ตรวจอินเทอร์เน็ต/);
  await expectValue("correcting without a connection", "999");
  await cutOff(false);
  await save.click();
  await see("saved", "บันทึกแล้ว");
  await see("saved", /ยังไม่ได้บันทึก/, "hidden");
  await amount.fill("888");
  await see("changed again", "บันทึกแล้ว", "hidden");

  // Whoever has looked at one month and then asks for another gets that one. Without loading the page anew.
  await page.goto(`${SITE}/app/entries`, { waitUntil: "networkidle" });
  const download = page.getByRole("link", { name: "โหลดเป็น Excel" });
  for (const wanted of ["เดือนนี้", "เดือนก่อน"]) {
    await download.click();
    await page.waitForURL(/download/);
    await page.getByRole("radio", { name: wanted, checked: true }).waitFor({ timeout: 8000 }).catch(() => problems.push(`download: ${wanted} is not chosen`));
    if (wanted === "เดือนก่อน") break;
    await page.goBack();
    await page.getByRole("link", { name: "เดือนก่อนหน้า" }).click();
    await page.waitForURL(/entries\?.*month=/);
  }
  return problems;
}

/** Sets something up for every month, changes, pauses and ends it, turns a reminder off and sets a day until when. */
async function setMonthly(page: Page): Promise<string[]> {
  const problems: string[] = [];
  const see = async (text: string | RegExp, state: "visible" | "detached" = "visible") => {
    await page.getByText(text).first().waitFor({ state, timeout: 8000 }).catch(() => problems.push(`monthly: "${text}" is not ${state}`));
  };
  await page.goto(`${SITE}/app/settings/monthly`, { waitUntil: "networkidle" });
  const add = page.getByRole("button", { name: "ตั้งรายการประจำ" });
  await add.click();
  await see("ใส่ชื่อรายการ เช่น ค่าเช่า");
  await page.getByLabel("ชื่อรายการ").fill("ค่าอินเทอร์เน็ต");
  await page.getByLabel("ยอดต่อเดือน").fill("599");
  await page.getByLabel("จ่ายทุกวันที่").selectOption("31");
  await add.click();
  await see("ตั้งแล้ว");
  const edit = page.getByRole("button", { name: "แก้ไข ค่าอินเทอร์เน็ต" });
  await edit.click();
  const line = page.locator("li", { has: page.getByRole("button", { name: "หยุดชั่วคราว" }) });
  await line.getByLabel("ยอดต่อเดือน").fill("649");
  problems.push(...(await problemsOf(page)).map((problem) => `monthly: ${problem}`));
  await page.screenshot({ path: `${PICTURES}/monthly-open-phone.png`, fullPage: true });
  await line.getByRole("button", { name: "บันทึก" }).click();
  await see("649.00");
  await edit.click();
  await page.getByRole("button", { name: "หยุดชั่วคราว" }).click();
  await see(/ทุกสิ้นเดือน หยุดชั่วคราว/);
  await edit.click();
  await page.getByRole("button", { name: "ใช้ต่อ" }).click();
  await see(/ทุกสิ้นเดือน หยุดชั่วคราว/, "detached");
  await edit.click();
  await page.getByRole("button", { name: "ยกเลิกรายการนี้" }).click();
  await page.getByRole("button", { name: "ยกเลิกรายการ", exact: true }).click();
  await edit.waitFor({ state: "detached", timeout: 8000 }).catch(() => problems.push("monthly: it is still there"));

  await page.goto(`${SITE}/app/settings/reminders`, { waitUntil: "networkidle" });
  const off = page.getByRole("group", { name: "สรุปปิดเดือน" }).getByText("ปิด", { exact: true });
  await off.click();
  await see("ยังไม่ได้บันทึก");
  await page.getByRole("button", { name: "บันทึก" }).click();
  await see("บันทึกแล้ว");
  await page.reload({ waitUntil: "networkidle" });
  if (!(await page.getByRole("group", { name: "สรุปปิดเดือน" }).getByRole("radio", { name: "ปิด", exact: true }).isChecked())) problems.push("reminders: it is on again");

  await page.goto(`${SITE}/app/entries/new`, { waitUntil: "networkidle" });
  const due = page.getByRole("group", { name: "ครบกำหนดจ่าย" });
  if (await due.isVisible()) problems.push("due date: asked for something that is paid");
  await page.getByLabel("ยอดชำระ").fill("2400");
  await page.getByLabel("รายละเอียด", { exact: true }).fill("ค่าของล็อตใหม่");
  await page.getByText("ยังไม่จ่าย", { exact: true }).click();
  const tomorrow = addDays(todayInBangkok(), 1);
  await due.getByLabel("วัน", { exact: true }).selectOption(String(Number(tomorrow.slice(8))));
  await page.getByRole("button", { name: "บันทึก", exact: true }).click();
  await see("เลือกวัน เดือน และปีให้ครบ");
  await page.screenshot({ path: `${PICTURES}/add-due-phone.png`, fullPage: true });
  await due.getByLabel("เดือน").selectOption(String(Number(tomorrow.slice(5, 7))));
  await due.getByLabel("ปี พ.ศ.").selectOption(tomorrow.slice(0, 4));
  await page.getByRole("button", { name: "บันทึก", exact: true }).click();
  await see("บันทึก “ค่าของล็อตใหม่” แล้ว");
  await see("พรุ่งนี้ครบกำหนดจ่าย");
  return problems;
}

/** Adds, renames and removes a category, then takes an entry out of the trash. */
async function changeCategories(page: Page): Promise<string[]> {
  const problems: string[] = [];
  const see = async (text: string, state: "visible" | "detached" = "visible") => {
    await page.getByText(text).first().waitFor({ state, timeout: 8000 }).catch(() => problems.push(`categories: "${text}" is not ${state}`));
  };
  await page.goto(`${SITE}/app/settings/categories`, { waitUntil: "networkidle" });
  const field = page.getByLabel("เพิ่มหมวดรายจ่าย");
  const add = page.locator("form", { has: field }).getByRole("button", { name: "เพิ่ม" });
  await field.fill("ค่าเช่า");
  await add.click();
  await see("มีหมวดชื่อนี้แล้ว");
  await field.fill("ค่าน้ำแข็ง");
  await add.click();
  await see("ค่าน้ำแข็ง");
  await page.getByRole("button", { name: "แก้ไขหมวด ค่าน้ำแข็ง" }).click();
  await page.getByLabel("ชื่อใหม่ของหมวด ค่าน้ำแข็ง").fill("น้ำแข็งและน้ำดื่ม");
  await page.getByRole("button", { name: "บันทึก" }).click();
  await see("น้ำแข็งและน้ำดื่ม");
  await page.getByRole("button", { name: "แก้ไขหมวด ค่าเช่า" }).click();
  await page.getByRole("button", { name: "ลบหมวดนี้" }).click();
  await see("จะย้ายไปหมวดอื่นๆ");
  problems.push(...(await problemsOf(page)).map((problem) => `categories: ${problem}`));
  await page.screenshot({ path: `${PICTURES}/categories-removing-phone.png` });
  await page.getByRole("button", { name: "ลบหมวด", exact: true }).click();
  await see("ลบหมวด “ค่าเช่า”", "detached");
  if (await page.getByRole("button", { name: "แก้ไขหมวด ค่าเช่า" }).count()) problems.push("categories: it is still there");

  await page.goto(`${SITE}/app/trash`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /กู้คืน/ }).first().click();
  await see("ไม่มีรายการในถังขยะ");
  return problems;
}

/** Asks for a month without entries, then downloads this year, and once more from the link below. */
async function downloadExcel(page: Page): Promise<string[]> {
  const problems: string[] = [];
  await page.goto(`${SITE}/app/entries`, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "โหลดเป็น Excel" }).click();
  await page.waitForURL(/entries\/download\?month=/);
  const send = page.getByRole("button", { name: "โหลดเป็น Excel" });
  await page.getByRole("radio", { name: /เลือกวันเอง/ }).check();
  await page.getByLabel("ปี พ.ศ.").first().selectOption({ label: "2560" });
  await page.getByLabel("ปี พ.ศ.").last().selectOption({ label: "2560" });
  await send.click();
  await page.getByText("ช่วงที่เลือกไม่มีรายการ").waitFor({ timeout: 8000 }).catch(() => problems.push("download: no word about an empty range"));
  if ((await page.getByLabel("ปี พ.ศ.").first().inputValue()) !== "2017") problems.push("download: the chosen year is gone");
  await page.getByRole("radio", { name: /ปีนี้/ }).check();
  for (const press of [() => send.click(), () => page.getByRole("link", { name: "แตะที่นี่เพื่อโหลดอีกครั้ง" }).click()]) {
    const [file] = await Promise.all([page.waitForEvent("download", { timeout: 15_000 }), press()]);
    if (!/^รายรับรายจ่าย .*\.xlsx$/.test(file.suggestedFilename())) problems.push(`download: the file is called ${file.suggestedFilename()}`);
    await file.saveAs(`${PICTURES}/download.xlsx`);
  }
  problems.push(...(await problemsOf(page)).map((problem) => `download: ${problem}`));
  await page.screenshot({ path: `${PICTURES}/download-ready-phone.png`, fullPage: true });
  return problems;
}

/** Takes everything out as a ZIP. */
async function downloadEverything(page: Page): Promise<string[]> {
  const problems: string[] = [];
  await page.goto(`${SITE}/app/settings`, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: /โหลดข้อมูลทั้งหมด/ }).click();
  const [file] = await Promise.all([
    page.waitForEvent("download", { timeout: 20_000 }),
    page.getByRole("button", { name: /โหลดข้อมูลทั้งหมด/ }).click(),
  ]);
  if (!/^ข้อมูลทั้งหมด .*\.zip$/.test(file.suggestedFilename())) problems.push(`everything: the file is called ${file.suggestedFilename()}`);
  await file.saveAs(`${PICTURES}/everything.zip`);
  return problems;
}

/** Changes the name of the business, closes the account and takes that back. */
async function changeBusinessAndClose(page: Page, userId: string): Promise<string[]> {
  const problems: string[] = [];
  const see = async (text: string, state: "visible" | "detached" = "visible") => {
    await page.getByText(text).first().waitFor({ state, timeout: 8000 }).catch(() => problems.push(`settings: "${text}" is not ${state}`));
  };
  const { name, value } = await sessionCookie({ userId });
  await page.context().addCookies([{ name, value, url: SITE, httpOnly: true }]);
  await page.goto(`${SITE}/app/settings/business`, { waitUntil: "networkidle" });
  await page.getByLabel("ชื่อธุรกิจ").fill("ร้านใหม่  ของเรา");
  await page.getByLabel("ประเภทธุรกิจ").selectOption("ค้าขาย");
  await page.getByRole("radio", { name: "จดแล้ว" }).check();
  await page.getByLabel("เลขประจำตัวผู้เสียภาษี").fill("123");
  await page.getByRole("button", { name: "บันทึก" }).click();
  await see("เลขไม่ถูกต้อง");
  await page.getByLabel("เลขประจำตัวผู้เสียภาษี").fill("0-1055-61234-56-0");
  await page.getByRole("button", { name: "บันทึก" }).click();
  await see("บันทึกแล้ว");
  const shown = [
    await page.getByLabel("ชื่อธุรกิจ").inputValue(),
    await page.getByLabel("ประเภทธุรกิจ").inputValue(),
    await page.getByLabel("เลขประจำตัวผู้เสียภาษี").inputValue(),
    await page.getByRole("radio", { name: "จดแล้ว" }).isChecked(),
  ].join(" / ");
  if (shown !== "ร้านใหม่ ของเรา / ค้าขาย / 0105561234560 / true") problems.push(`settings: shows ${shown}`);
  await page.screenshot({ path: `${PICTURES}/business-saved-phone.png`, fullPage: true });

  await page.goto(`${SITE}/app/settings/close`, { waitUntil: "networkidle" });
  const field = page.getByLabel("พิมพ์ชื่อธุรกิจเพื่อยืนยัน");
  const close = page.getByRole("button", { name: "ปิดบัญชีและลบข้อมูล" });
  await field.fill("ร้านอื่น");
  await close.click();
  await see("ชื่อไม่ตรง");
  await field.fill("ร้านใหม่ ของเรา");
  await close.click();
  await see("จะถูกลบวันที่");
  problems.push(...(await problemsOf(page)).map((problem) => `closing: ${problem}`));
  await page.getByRole("button", { name: "ยกเลิกการลบ" }).click();
  await see("จะถูกลบวันที่", "detached");
  await close.waitFor({ timeout: 8000 }).catch(() => problems.push("closing: the form does not come back"));
  return problems;
}

const filePath = (businessId: string, type: string) => `${businessId}/check.${type}`;

/** A shop with 60 entries of every kind, and one that has just signed up. */
async function fill(db: Awaited<ReturnType<typeof createTestDb>>) {
  const shop = await addBusiness(db, "บ้านสวนกาแฟ");
  const empty = await addBusiness(db, "ร้านที่เพิ่งสมัครวันนี้และมีชื่อยาวมากจนต้องขึ้นบรรทัดใหม่");
  const closed = await addBusiness(db, "ร้านที่ปิดบัญชีแล้ว");
  const busy = await addBusiness(db, "ร้านที่เน็ตหลุดบ่อย");
  const { id: entryId } = await addTransaction(db, busy, { docDate: todayInBangkok(), description: "ค่าน้ำแข็ง", total: 51300 });
  await addTransaction(db, busy, { docDate: addDays(`${todayInBangkok().slice(0, 8)}01`, -1), description: "ค่าน้ำดื่ม", total: 9900 });
  await db.update(schema.businesses).set({ deleteAfter: new Date(Date.now() + 5 * 24 * 3600_000) }).where(eq(schema.businesses.id, closed.businessId));
  const { businessId } = shop;
  const added = await db
    .insert(schema.categories)
    .values(
      (["expense", "income"] as const).flatMap((direction) =>
        DEFAULT_CATEGORIES[direction]
          .filter((name) => name !== "อื่นๆ")
          .map((name, position) => ({ businessId, direction, name, position })),
      ),
    )
    .returning();
  // The last one, as after signing up.
  await db.update(schema.categories).set({ position: 99 }).where(eq(schema.categories.name, "อื่นๆ"));
  const categoryId = (name: string) => added.find((category) => category.name === name)?.id;

  // One of the invented bills of the front page, photographed on a table.
  const paper = await sharp("public/bills/pajaew.webp").resize({ width: 640 }).toBuffer();
  const table = sharp({ create: { width: 760, height: 900, channels: 3, background: "#7c5a3c" } });
  const bytes = new Uint8Array(await table.composite([{ input: paper }]).jpeg().toBuffer());
  const document = await PDFDocument.create();
  document.addPage([420, 595]).drawText("Invoice 1,284.00", { x: 60, y: 500 });
  const keep = async (type: string, mediaType: string, content: Uint8Array) => {
    await folderFiles(FILES).put(filePath(businessId, type), content, mediaType);
    const [file] = await db
      .insert(schema.files)
      .values({ businessId, storagePath: filePath(businessId, type), sha256: createHash("sha256").update(content).digest("hex"), mediaType, sizeBytes: content.length })
      .returning();
    return file;
  };
  const file = await keep("jpg", "image/jpeg", bytes);
  const pdf = await keep("pdf", "application/pdf", await document.save());

  const today = todayInBangkok();
  const old = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  const bill = { kind: "receipt", fileId: file.id } as const;
  const add = (change: Parameters<typeof addTransaction>[2]) =>
    addTransaction(db, shop, { createdAt: old, docDate: today, ...change });
  const income = { direction: "income", categoryId: categoryId("ขายสินค้า") } as const;
  const typed = await add({ ...income, description: "ขายหน้าร้าน", total: 642000 });
  await add({ description: "ค่าน้ำแข็ง", total: 8000 });
  await add({ ...bill, vendorName: "ร้านวัสดุ ช่างเมฆ", description: "ถุงกระดาษ", total: 51300 });
  const photo = await add({ ...bill, vendorName: "เจ๊หมวยผักสด", description: "ผักรวม", total: 61600, status: "needs_review", doubts: [{ field: "total", why: "unclear" }, { field: "docDate", why: "unclear" }] });
  const foreign = await add({ ...bill, vendorName: "Bluebird Hosting", description: "Cloud server", total: null, status: "incomplete", currency: "USD", originalTotalText: "24.00", doubts: [{ field: "currency", why: "foreign_currency" }] });
  await add({ kind: "invoice", vendorName: "บริษัท ชื่อยาวมากเพื่อดูว่าหน้าจอเล็กตัดบรรทัดได้ถูกต้องหรือไม่ จำกัด (มหาชน) สาขาที่ 00012", description: "ค่าเช่า", categoryId: categoryId("ค่าเช่า"), total: 1234567890, paid: false });
  // Sent just now, but the bill is an old one.
  await add({ ...bill, vendorName: "ร้านป้าแจ๋ว", description: "กับข้าว", total: 63900, docDate: "2026-05-14", createdAt: new Date() });
  for (let i = 0; i < 53; i++) {
    await add({ docDate: addDays(today, -i), description: i % 2 ? "ผักและเนื้อ" : "ค่าเช่าแผง", categoryId: categoryId(i % 2 ? "วัตถุดิบ/สินค้าเพื่อขาย" : "ค่าเช่า"), total: 10_000 + i * 725 });
  }
  const taxInvoice = { ...bill, kind: "tax_invoice", hasTaxInvoice: true, vendorName: "บริษัท เมฆขาวซัพพลาย จำกัด", description: "กล่องและถุง", vendorTaxId: "0105561234560", docNumber: "IV6987-9636", subtotal: 120000, vat: 8400, total: 128400 } as const;
  const tax = await add({ ...taxInvoice, status: "needs_review", doubts: [{ field: "docNumber", why: "unclear" }] });
  const asPdf = await add({ ...taxInvoice, fileId: pdf.id });
  const deleted = await add({ ...taxInvoice, description: "ซื้อซ้ำ", deletedAt: new Date() });
  const due = await add({ kind: "invoice", vendorName: "ร้านส่งวัตถุดิบ", description: "ค่าของ", total: 240000, paid: false, dueDate: addDays(today, 1) });
  await add({ description: "ค่าน้ำ", total: 43000, paid: false, dueDate: addDays(today, -3) });
  await db.insert(schema.monthlyEntries).values(
    ([["ค่าเช่าร้าน", "ค่าเช่า", 800000, 5, false], ["เงินเดือนพนักงานประจำร้านและผู้ช่วยในครัวทุกคน", "อื่นๆ", 1234567800, 31, false], ["ค่าที่จอดรถ", "อื่นๆ", 120000, 10, true]] as const).map(
      ([description, category, total, day, paused]) => ({ businessId, direction: "expense" as const, description, categoryId: categoryId(category) ?? shop.expenseCategoryId, total, day, paused, nextDate: addDays(today, 20), sourceMessageId: description }),
    ),
  );
  const one = { due: due.id, typed: typed.id, photo: photo.id, foreign: foreign.id, tax: tax.id, pdf: asPdf.id, deleted: deleted.id };

  // Near the end of the quota of the shop, and of the budget for the AI of this day.
  await db.insert(schema.aiUsage).values(
    Array.from({ length: 82 }, () => ({ businessId, model: "gpt-6-luna", inputTokens: 7000, outputTokens: 260, costUsd: 0.0103, ms: 2900, outcome: "saved" })),
  );
  const owner = await addBusiness(db, "ร้านของเจ้าของระบบ");
  const identity = { channel: "line", externalId: "U-owner" } as const;
  await db.insert(schema.userIdentities).values({ ...identity, userId: owner.userId });
  await db.insert(schema.serviceOwners).values(identity);
  await db.insert(schema.inboundEvents).values({ channel: "line", externalId: "1", senderId: "U-owner", status: "failed", lastError: "worker_died", attempts: 4, payload: { kind: "text", text: "ความลับในข้อความ" } as never });
  const [person] = await db.insert(schema.users).values({ name: "คุณสมชาย" }).returning();
  await db.insert(schema.invites).values({ name: "คุณสมชาย", contact: "081-234-5678", userId: person.id });

  const month = today.slice(0, 7);
  const summary = monthText(month, await withScope(db, { userId: shop.userId }, (tx) => monthTotals(tx, businessId, month)), "");
  const inChat = summary.kind === "text" ? summary.text : "";
  return { shop, empty, closed, busy: { ...busy, entryId }, owner, one, bill: bytes, inChat };
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
