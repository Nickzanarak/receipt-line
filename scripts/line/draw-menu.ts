import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import sharp from "sharp";
import { MENU, MENU_SIZE } from "../../src/channels/line/menu";

/** Draws the picture of the menu, `npx tsx scripts/line/draw-menu.ts`, after a change to MENU. */
export const MENU_PICTURE = path.resolve("scripts/line/menu.jpg");
const SCALE = 2;

const ICONS: Record<string, string> = {
  month: `<path d="M4 20h16M7 20v-7M12 20V6M17 20v-10"/>`,
  web: `<rect x="3.5" y="5" width="17" height="14" rx="1"/><path d="M3.5 9.5h17M8 13.5h8M8 16h5"/>`,
  quota: `<path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2z"/><path d="M9 8.5h6M9 12h6"/>`,
  help: `<circle cx="12" cy="12" r="8.5"/><path d="M9.7 9.6a2.4 2.4 0 1 1 3.4 2.2c-.8.4-1.1.9-1.1 1.7"/><path d="M12 16.6v.1"/>`,
};

async function font(name: string, weight: number) {
  const parts = await Promise.all(
    ["thai", "latin"].map((part) =>
      readFile(path.resolve(`node_modules/@fontsource/${name}/files/${name}-${part}-${weight}-normal.woff2`)),
    ),
  );
  const ranges = ["U+0E00-0E7F", "U+0000-00FF"];
  return parts
    .map(
      (bytes, i) => `@font-face { font-family: ${name}; font-weight: ${weight}; unicode-range: ${ranges[i]};
        src: url(data:font/woff2;base64,${bytes.toString("base64")}); }`,
    )
    .join("\n");
}

/** One of the invented bills, with the red pen around its sum. */
async function bill() {
  const picture = await readFile(path.resolve("public/bills/pajaew.webp"));
  return `<div class="bill"><img src="data:image/webp;base64,${picture.toString("base64")}">
    <svg viewBox="0 0 100 40"><path d="M66 6C34-1 5 4 6 20S52 40 80 33 98 4 44 5"/></svg></div>`;
}

async function main() {
  const px = (n: number) => `${n / SCALE}px`;
  const paper = await bill();
  const tiles = MENU.map(({ label, hint, does, bounds: { x, y, width, height } }) => {
    const drawing = does === "how" ? paper : `<svg class="icon" viewBox="0 0 24 24">${ICONS[does]}</svg>`;
    return `<section class="${does} ${width > 1000 ? "large" : ""}" style="left:${px(x)};top:${px(y)};width:${px(width)};height:${px(height)}">
      ${drawing}<p><b>${label}</b><span>${hint}</span></p></section>`;
  }).join("");
  const html = `<!doctype html><meta charset="utf-8"><style>
    ${await font("sarabun", 700)} ${await font("sriracha", 400)}
    body { margin: 0; width: ${px(MENU_SIZE.width)}; height: ${px(MENU_SIZE.height)}; position: relative; background: #1b1b1b; font-family: sarabun; }
    section { position: absolute; box-sizing: border-box; border: 1.5px solid #1b1b1b; background: #fff; color: #1b1b1b; overflow: hidden;
      display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
    .icon { width: 112px; height: 112px; fill: none; stroke: #1b1b1b; stroke-width: 1.3; stroke-linecap: round; stroke-linejoin: round; }
    p { margin: 0; }
    b { display: block; font-size: 56px; line-height: 1.5; margin-top: 10px; }
    span { font: 42px/1.35 sriracha; color: #b80f18; }
    .large b { font-size: 72px; margin: 0; }
    .large span { font-size: 50px; }
    .how { background: #ededeb; flex-direction: row; gap: 34px; justify-content: flex-start; text-align: left; }
    .month { background: #1b1b1b; color: #fff; }
    .month .icon { stroke: #fff; width: 132px; height: 132px; }
    .month span { color: #fff; }
    .bill { position: relative; flex: none; width: 262px; margin-left: 28px; rotate: -5deg; }
    .bill img { display: block; width: 100%; filter: drop-shadow(0 8px 12px rgb(0 0 0 / 0.35)); }
    .bill svg { position: absolute; right: 0; bottom: 19%; width: 84px; height: 36px; fill: none; stroke: #b80f18; stroke-width: 5; stroke-linecap: round; overflow: visible; }
  </style>${tiles}`;
  const browser = await chromium.launch({ channel: "msedge" }).catch(() => chromium.launch({ channel: "chrome" }));
  try {
    const viewport = { width: MENU_SIZE.width / SCALE, height: MENU_SIZE.height / SCALE };
    const page = await browser.newPage({ viewport, deviceScaleFactor: SCALE });
    await page.setContent(html);
    await page.evaluate(() => document.fonts.ready);
    const picture = await sharp(await page.screenshot()).jpeg({ quality: 88 }).toBuffer();
    await writeFile(MENU_PICTURE, picture);
    console.log(`วาดเมนูแล้ว ${Math.round(picture.byteLength / 1024)} KB: ${MENU_PICTURE}`);
  } finally {
    await browser.close();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
