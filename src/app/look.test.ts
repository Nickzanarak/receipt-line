import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8");
const colour = (name: string) => {
  const value = new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6});`, "i").exec(css)?.[1];
  if (!value) throw new Error(`globals.css has no colour ${name}`);
  return value;
};

/** How light a colour is, by the formula of WCAG 2. */
function lightness(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const part = parseInt(hex.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [dark, light] = [lightness(a), lightness(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

test.each([
  ["ink", "paper"],
  ["ink", "tray"],
  ["quiet", "paper"],
  ["quiet", "tray"],
  ["brand", "paper"],
  ["brand", "tray"],
  ["paper", "brand"],
  ["paper", "ink"],
  ["paper", "problem"],
  ["income", "paper"],
  ["expense", "paper"],
  ["check", "paper"],
  ["check", "tray"],
  ["problem", "paper"],
])("text in %s is easy to read on %s", (text, background) => {
  expect(contrast(colour(text), colour(background))).toBeGreaterThanOrEqual(4.5);
});

test("the edge of a field is easy to see", () => {
  expect(contrast(colour("field"), colour("paper"))).toBeGreaterThanOrEqual(3);
});
