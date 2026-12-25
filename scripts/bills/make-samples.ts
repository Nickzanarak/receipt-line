import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser } from "playwright-core";
import sharp from "sharp";
import { billHtml } from "./bill-html";
import { sampleBills, type SampleBill } from "./sample-bills";

const FOLDER = path.resolve("private/sample-bills");
const TABS = 4;

/** Draws the sample bills with the Edge or Chrome already on this computer. */
async function main() {
  await mkdir(FOLDER, { recursive: true });
  const browser = await openBrowser();
  try {
    const waiting = sampleBills();
    const labels = waiting.map(({ label }) => label);
    const drawAll = async () => {
      for (let bill = waiting.shift(); bill; bill = waiting.shift()) {
        await writeFile(path.join(FOLDER, bill.label.file), await draw(browser, bill));
      }
    };
    await Promise.all(Array.from({ length: TABS }, drawAll));
    await writeFile(path.join(FOLDER, "labels.json"), JSON.stringify(labels, null, 2));
    console.log(`สร้างบิลจำลอง ${labels.length} ใบไว้ที่ ${FOLDER}`);
  } finally {
    await browser.close();
  }
}

async function openBrowser(): Promise<Browser> {
  return chromium.launch({ channel: "msedge" }).catch(() => chromium.launch({ channel: "chrome" }));
}

async function draw(browser: Browser, bill: SampleBill): Promise<Uint8Array> {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  try {
    await page.setContent(billHtml(bill));
    await page.evaluate(() => document.fonts.ready);
    if (bill.label.file.endsWith(".pdf")) return await page.pdf({ format: "A4", scale: 0.6 });
    const picture = await page.locator("main > .slip, main.desk").screenshot();
    return await sharp(picture)
      .jpeg({ quality: bill.photo === "hard" ? 55 : 80 })
      .withExif({ IFD0: { ImageDescription: "Invented test bill, not a real document" } })
      .toBuffer();
  } finally {
    await page.close();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
