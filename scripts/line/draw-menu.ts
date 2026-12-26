import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import sharp from "sharp";
import { MENU, MENU_SIZE } from "../../src/channels/line/menu";

/** Draws the picture of the menu, `npx tsx scripts/line/draw-menu.ts`, after a change to MENU. */
export const MENU_PICTURE = path.resolve("scripts/line/menu.jpg");
const SCALE = 2;

const ICONS: Record<string, string> = {
  how: `<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3.5"/>`,
  month: `<path d="M4 20h16M7 20v-7M12 20V6M17 20v-10"/>`,
  web: `<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M3.5 9.5h17M8 13.5h8M8 16h5"/>`,
  quota: `<path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2z"/><path d="M9 8.5h6M9 12h6"/>`,
  help: `<circle cx="12" cy="12" r="8.5"/><path d="M9.7 9.6a2.4 2.4 0 1 1 3.4 2.2c-.8.4-1.1.9-1.1 1.7"/><path d="M12 16.6v.1"/>`,
};

async function font(weight: number) {
  const parts = await Promise.all(
    ["thai", "latin"].map((part) =>
      readFile(path.resolve(`node_modules/@fontsource/sarabun/files/sarabun-${part}-${weight}-normal.woff2`)),
    ),
  );
  const ranges = ["U+0E00-0E7F", "U+0000-00FF"];
  return parts
    .map(
      (bytes, i) => `@font-face { font-family: Sarabun; font-weight: ${weight}; unicode-range: ${ranges[i]};
        src: url(data:font/woff2;base64,${bytes.toString("base64")}); }`,
    )
    .join("\n");
}

async function main() {
  const px = (n: number) => `${n / SCALE}px`;
  const tiles = MENU.map(({ label, hint, does, bounds: { x, y, width, height } }) => {
    const isLarge = width > 1000;
    return `<section class="${isLarge ? "large" : ""}" style="left:${px(x)};top:${px(y)};width:${px(width)};height:${px(height)}">
      <svg viewBox="0 0 24 24">${ICONS[does]}</svg><b>${label}</b><span>${hint}</span></section>`;
  }).join("");
  const html = `<!doctype html><meta charset="utf-8"><style>
    ${await font(400)} ${await font(700)}
    body { margin: 0; width: ${px(MENU_SIZE.width)}; height: ${px(MENU_SIZE.height)}; position: relative; background: #d9e5e2; font-family: Sarabun; }
    section { position: absolute; box-sizing: border-box; border: 2px solid #d9e5e2; background: #fff; color: #1f2937;
      display: flex; flex-direction: column; align-items: center; justify-content: center; }
    svg { width: 118px; height: 118px; fill: none; stroke: #0f766e; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }
    b { font-size: 56px; line-height: 1.5; margin-top: 14px; }
    span { font-size: 38px; line-height: 1.4; color: #4b5563; }
    .large { background: #0f766e; color: #fff; }
    .large svg { stroke: #fff; width: 140px; height: 140px; }
    .large b { font-size: 76px; }
    .large span { font-size: 44px; color: #d1ebe6; }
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
