import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { ClipFigure, type Pose, POSES, SmallBill } from "../../src/components/clip";
import type { Mood } from "../../src/chat/types";

/*
  Draws our character as it moves in the chat, `npx tsx scripts/line/draw-clip.tsx`,
  after a change to src/components/clip.tsx. LINE plays APNG files of at most 300 KB.
  Raise VERSION in src/channels/line/card.ts as well: phones keep the old pictures.
*/
const FOLDER = path.resolve("public/clip");
const WIDTH = 276;
const HEIGHT = 300;
const FRAMES = 20;
const FRAME_MS = 70;
/** Then it stands still, so that a long chat does not wriggle. */
const PLAYS = 3;
const MOST_BYTES = 300 * 1024;

const wave = (t: number, times = 1) => Math.sin(t * times * 2 * Math.PI);
/** Goes from 0 to 1 and back, between these parts of the time. */
const bump = (t: number, from: number, to: number) => (t <= from || t >= to ? 0 : Math.sin(((t - from) / (to - from)) * Math.PI));

/** What it does at `t`, from 0 to 1. At 0 it stands as in POSES. */
const MOVES: Record<Mood, (t: number) => Pose> = {
  hello: (t) => ({
    ...POSES.hello,
    head: -4 + wave(t) * 4,
    earLeft: wave(t, 2) * 7,
    earRight: 8 - wave(t, 2) * 7,
    armRight: [[198 + wave(t, 3) * 4, 150], [200 + wave(t, 3) * 15, 112 + Math.abs(wave(t, 3)) * 3]],
    up: bump(t, 0.6, 0.85) * 12,
  }),
  send: (t) => ({
    ...POSES.send,
    head: 5 + wave(t) * 3,
    earRight: 10 + bump(t, 0.35, 0.7) * 16,
    armLeft: [[46, 176 - wave(t) * 4], [32, 142 - wave(t) * 8]],
    eyes: bump(t, 0.3, 0.6) > 0.3 ? "glad" : "open",
    front: <g opacity={bump(t, 0.25, 0.65) > 0.2 || t === 0 ? 1 : 0}>{POSES.send.front}</g>,
  }),
  sum: (t) => ({
    ...POSES.sum,
    head: 4 - wave(t) * 5,
    earLeft: -8 + wave(t, 2) * 6,
    armRight: [[196, 186], [212 + wave(t, 2) * 6, 150 - bump(t, 0.1, 0.9) * 16]],
    look: [1 - bump(t, 0.5, 0.9) * 1.6, -0.3 + bump(t, 0.5, 0.9)],
  }),
  carry: (t) => ({
    ...POSES.carry,
    lean: wave(t) * 5,
    up: Math.abs(wave(t)) * 7,
    head: -7 + wave(t) * 5,
    earLeft: 10 + wave(t, 2) * 8,
    earRight: 14 - wave(t, 2) * 8,
  }),
  done: (t) => {
    const jump = bump(t, 0.05, 0.4) + bump(t, 0.4, 0.68) * 0.6;
    const lift = jump * 26;
    return {
      ...POSES.done,
      up: jump * 24,
      head: -5 + wave(t) * 5,
      earLeft: -10 + jump * 24,
      earRight: 12 + jump * 14,
      armLeft: [[46, 168 - lift * 0.4], [38, 138 - lift]],
      armRight: [[198, 168 - lift * 0.4], [206, 138 - lift]],
      legLeft: [[95 - jump * 8, 246], [95 - jump * 14, 262 - jump * 8]],
      legRight: [[148 + jump * 8, 246], [147 + jump * 14, 262 - jump * 8]],
    };
  },
  check: (t) => ({
    ...POSES.check,
    head: 8 - bump(t, 0.1, 0.5) * 12,
    earRight: 14 + bump(t, 0.5, 0.8) * 14,
    look: [0.9 - bump(t, 0.05, 0.55) * 1.7, 0.5],
    armRight: [[196, 186], [208 + wave(t, 3) * 5, 162 + wave(t, 3) * 7]],
  }),
  bin: (t) => {
    const fall = Math.max(0, (t - 0.25) / 0.45);
    return {
      ...POSES.bin,
      head: 6 + bump(t, 0.3, 0.95) * 5,
      look: [-0.8, Math.min(1, 0.3 + fall * 0.7)],
      inLeft: fall < 1 && (
        <g transform={`translate(${-fall * 6} ${fall * 46})`} opacity={1 - fall ** 3}>
          <SmallBill turn={188 + fall * 50} scale={0.8} />
        </g>
      ),
    };
  },
};

async function main() {
  await mkdir(FOLDER, { recursive: true });
  for (const [mood, move] of Object.entries(MOVES)) {
    const frames = await Promise.all(Array.from({ length: FRAMES }, (_, i) => draw(move(i / FRAMES))));
    const file = animated(frames);
    if (file.byteLength > MOST_BYTES) throw new Error(`${mood} has ${Math.round(file.byteLength / 1024)} KB, LINE plays at most 300`);
    await writeFile(path.join(FOLDER, `${mood}.png`), file);
    console.log(`${mood}.png ${Math.round(file.byteLength / 1024)} KB`);
  }
}

const draw = (pose: Pose) =>
  sharp(
    Buffer.from(
      renderToStaticMarkup(
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -14 276 300" width={WIDTH} height={HEIGHT}>
          <ClipFigure {...pose} />
        </svg>,
      ),
    ),
  )
    .ensureAlpha()
    .raw()
    .toBuffer();

/** An APNG of pictures of the same size. sharp cannot write these. */
function animated(frames: Buffer[]): Buffer {
  const colours = coloursOf(frames);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(WIDTH, 0);
  header.writeUInt32BE(HEIGHT, 4);
  // 8 bits that name one of 256 colours.
  header.set([8, 3, 0, 0, 0], 8);
  const control = Buffer.alloc(8);
  control.writeUInt32BE(frames.length, 0);
  control.writeUInt32BE(PLAYS, 4);
  let order = 0;
  const number = () => {
    const bytes = Buffer.alloc(4);
    bytes.writeUInt32BE(order++);
    return bytes;
  };
  const pictures = frames.flatMap((pixels, i) => {
    const frame = Buffer.alloc(22);
    frame.writeUInt32BE(WIDTH, 0);
    frame.writeUInt32BE(HEIGHT, 4);
    frame.writeUInt16BE(FRAME_MS, 16);
    frame.writeUInt16BE(1000, 18);
    const data = deflateSync(named(pixels, colours), { level: 9 });
    return [chunk("fcTL", number(), frame), i === 0 ? chunk("IDAT", data) : chunk("fdAT", number(), data)];
  });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("acTL", control),
    chunk("PLTE", Buffer.from(colours.flatMap((colour) => [colour >>> 24, (colour >>> 16) & 255, (colour >>> 8) & 255]))),
    chunk("tRNS", Buffer.from(colours.map((colour) => colour & 255))),
    ...pictures,
    chunk("IEND"),
  ]);
}

function chunk(type: string, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat([Buffer.from(type, "latin1"), ...parts]);
  const [size, check] = [Buffer.alloc(4), Buffer.alloc(4)];
  size.writeUInt32BE(body.byteLength - 4);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([size, body, check]);
}

/** Edges have many shades that nobody tells apart. */
const colourAt = (pixels: Buffer, at: number) => {
  const alpha = Math.round(pixels[at + 3] / 36.43) * 36.43;
  if (alpha < 1) return 0;
  const shade = (value: number) => Math.round(Math.round(value / 17) * 17);
  return ((shade(pixels[at]) << 24) | (shade(pixels[at + 1]) << 16) | (shade(pixels[at + 2]) << 8) | Math.round(alpha)) >>> 0;
};

function coloursOf(frames: Buffer[]): number[] {
  const uses = new Map<number, number>();
  for (const pixels of frames) {
    for (let at = 0; at < pixels.byteLength; at += 4) {
      const colour = colourAt(pixels, at);
      uses.set(colour, (uses.get(colour) ?? 0) + 1);
    }
  }
  return [...uses].sort((a, b) => b[1] - a[1]).slice(0, 256).map(([colour]) => colour);
}

/** Each pixel as the number of its colour, or of the one most like it. */
function named(pixels: Buffer, colours: number[]): Buffer {
  const numbers = new Map(colours.map((colour, i) => [colour, i]));
  const parts = (colour: number) => [colour >>> 24, (colour >>> 16) & 255, (colour >>> 8) & 255, colour & 255];
  const nearest = (colour: number) => {
    const wanted = parts(colour);
    const far = (other: number) => parts(other).reduce((sum, part, i) => sum + (part - wanted[i]) ** 2, 0);
    return colours.reduce((best, other, i) => (far(other) < far(colours[best]) ? i : best), 0);
  };
  const lines = Buffer.alloc((WIDTH + 1) * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const colour = colourAt(pixels, (y * WIDTH + x) * 4);
      let i = numbers.get(colour);
      if (i === undefined) numbers.set(colour, (i = nearest(colour)));
      lines[y * (WIDTH + 1) + 1 + x] = i;
    }
  }
  return lines;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
