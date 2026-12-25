import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser } from "playwright-core";
import sharp from "sharp";
import { billHtml } from "./bill-html";
import { sampleBills, type SampleBill } from "./sample-bills";

const FOLDER = path.resolve("private/sample-bills");
/** Separate browsers, because tabs of one browser take turns drawing. */
const BROWSERS = 5;
/** Gives pictures about as large as a phone photo or a saved bank slip. */
const PIXEL_RATIO = 2;

/** Draws the sample bills with the Edge or Chrome already on this computer. */
async function main() {
  await mkdir(FOLDER, { recursive: true });
  const waiting = sampleBills();
  const labels = waiting.map(({ label }) => label);
  const drawAll = async () => {
    const browser = await openBrowser();
    try {
      for (let bill = waiting.shift(); bill; bill = waiting.shift()) {
        await writeFile(path.join(FOLDER, bill.label.file), await draw(browser, bill));
      }
    } finally {
      await browser.close();
    }
  };
  await Promise.all(Array.from({ length: BROWSERS }, drawAll));
  await writeFile(path.join(FOLDER, "labels.json"), JSON.stringify(labels, null, 2));
  console.log(`สร้างบิลจำลอง ${labels.length} ใบไว้ที่ ${FOLDER}`);
}

async function openBrowser(): Promise<Browser> {
  return chromium.launch({ channel: "msedge" }).catch(() => chromium.launch({ channel: "chrome" }));
}

async function draw(browser: Browser, bill: SampleBill): Promise<Uint8Array> {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: PIXEL_RATIO });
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
