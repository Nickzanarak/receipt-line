import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { chromium } from "playwright-core";
import sharp from "sharp";
import { MENU, MENU_SIZE } from "../../src/channels/line/menu";
import { ClipFigure, type PoseName, POSES } from "../../src/components/clip";

/** Draws the picture of the menu, `npx tsx scripts/line/draw-menu.ts`, after a change to MENU. */
export const MENU_PICTURE = path.resolve("scripts/line/menu.jpg");
const SCALE = 2;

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

/** The sheets of a bill book: white, yellow, pink and blue, each torn off at the bottom. */
const LOOKS: Record<(typeof MENU)[number]["does"], { pose: PoseName; colour: string; tilt: number }> = {
  how: { pose: "send", colour: "#ffdf6b", tilt: -0.5 },
  month: { pose: "sum", colour: "#ffb9c8", tilt: 0.5 },
  web: { pose: "web", colour: "#b9d6f8", tilt: 0.6 },
  quota: { pose: "carry", colour: "#ffffff", tilt: -0.5 },
  help: { pose: "lost", colour: "#ffdf6b", tilt: 0.5 },
  "last-month": { pose: "sum", colour: "#ffffff", tilt: 0 },
};

function sheet(width: number, height: number, colour: string) {
  const teeth = Math.round(width / 21);
  const step = width / teeth;
  const edge = Array.from({ length: teeth }, (_, i) => `L${(width - (i + 0.5) * step).toFixed(1)} ${height}L${(width - (i + 1) * step).toFixed(1)} ${height - 11}`).join("");
  return `<svg class="sheet" viewBox="0 0 ${width} ${height}"><path d="M0 0H${width}V${height - 11}${edge}Z" fill="${colour}" stroke="#1b1b1b" stroke-width="4.5" stroke-linejoin="round"/></svg>`;
}

async function main() {
  const px = (n: number) => `${n / SCALE}px`;
  const GAP = 11;
  const tiles = MENU.map(({ label, hint, does, bounds: { x, y, width, height } }) => {
    const { pose, colour, tilt } = LOOKS[does];
    const [w, h] = [width / SCALE - GAP * 2, height / SCALE - GAP * 2];
    const figure = renderToStaticMarkup(createElement(ClipFigure, POSES[pose]));
    return `<section class="${width > 1000 ? "large" : ""}" style="left:${x / SCALE + GAP}px;top:${y / SCALE + GAP}px;width:${w}px;height:${h}px;rotate:${tilt}deg">
      ${sheet(w, h, colour)}<svg class="clip" viewBox="-6 -4 262 288">${figure}</svg><p><b>${label}</b><span>${hint}</span></p></section>`;
  }).join("");
  const html = `<!doctype html><meta charset="utf-8"><style>
    ${await font("sarabun", 700)} ${await font("sriracha", 400)}
    body { margin: 0; width: ${px(MENU_SIZE.width)}; height: ${px(MENU_SIZE.height)}; position: relative; overflow: hidden; font-family: sarabun; color: #1b1b1b;
      background: #c9c9c5; }
    section { position: absolute; }
    svg { position: absolute; overflow: visible; }
    .sheet { inset: 0; width: 100%; height: 100%; filter: drop-shadow(0 5px 5px rgb(0 0 0 / 0.28)); }
    p { position: absolute; margin: 0; left: 0; right: 0; bottom: 30px; text-align: center; }
    b { display: block; font-size: 57px; line-height: 1.35; }
    span { display: block; font: 40px/1.3 sriracha; color: #a10d15; }
    .clip { height: 228px; width: 207px; left: calc(50% - 103px); top: 12px; }
    .large p { left: 34px; right: auto; bottom: auto; top: 118px; text-align: left; }
    .large b { font-size: 65px; }
    .large span { font-size: 47px; }
    .large .clip { height: 332px; width: 302px; left: auto; right: -14px; top: 30px; }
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
