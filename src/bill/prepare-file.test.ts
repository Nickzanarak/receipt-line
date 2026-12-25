import { readFile } from "node:fs/promises";
import { deflateSync } from "node:zlib";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { describe, expect, test, vi } from "vitest";
import { FileRejected, prepareFile, type PreparedFile } from "@/bill/prepare-file";

const RED = { r: 200, g: 30, b: 30 };
const MAX_BYTES = 10 * 1024 * 1024;

const fixture = (name: string) => readFile(new URL(`../../tests/fixtures/${name}`, import.meta.url));

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: RED } });

/** Noise compresses badly, so a file cut in half really loses picture data. */
const noisyJpeg = () =>
  sharp({
    create: {
      width: 400,
      height: 400,
      channels: 3,
      background: RED,
      noise: { type: "gaussian", mean: 128, sigma: 40 },
    },
  })
    .jpeg()
    .toBuffer();

async function pdf(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([200, 200]);
  return doc.save();
}

async function image(bytes: Uint8Array) {
  const file = await prepareFile(bytes);
  if (file.kind !== "image") throw new Error("expected an image");
  return file;
}

async function pixel(file: Extract<PreparedFile, { kind: "image" }>, left: number, top: number) {
  const { data } = await sharp(Buffer.from(file.base64, "base64"))
    .extract({ left, top, width: 1, height: 1 })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return [...data];
}

async function rejection(bytes: Uint8Array) {
  const error = await prepareFile(bytes).then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(FileRejected);
  return (error as FileRejected).reason;
}

describe("images", () => {
  test("shrinks a large photo to 2576 px on the long edge", async () => {
    const file = await image(await solid(4000, 3000).jpeg().toBuffer());
    expect(file).toMatchObject({ mediaType: "image/jpeg", width: 2576, height: 1932 });
    const actual = await sharp(Buffer.from(file.base64, "base64")).metadata();
    expect(actual).toMatchObject({ format: "jpeg", width: 2576, height: 1932 });
  });

  test("keeps a small PNG's size and puts transparency on white", async () => {
    const transparent = { r: 0, g: 0, b: 0, alpha: 0 };
    const png = await sharp({
      create: { width: 800, height: 600, channels: 4, background: transparent },
    })
      .png()
      .toBuffer();
    const file = await image(png);
    expect(file).toMatchObject({ mediaType: "image/jpeg", width: 800, height: 600 });
    expect(await pixel(file, 400, 300)).toEqual([255, 255, 255]);
  });

  test("reads WebP", async () => {
    expect(await image(await solid(50, 40).webp().toBuffer())).toMatchObject({
      width: 50,
      height: 40,
    });
  });

  test("turns a sideways phone photo upright", async () => {
    // Red on the left half of the stored pixels; orientation 6 means "rotate
    // 90 degrees clockwise to view", which puts the red half on top.
    const left = await solid(50, 50).png().toBuffer();
    const sideways = await sharp({
      create: { width: 100, height: 50, channels: 3, background: "white" },
    })
      .composite([{ input: left, left: 0, top: 0 }])
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();

    const file = await image(sideways);
    expect(file).toMatchObject({ width: 50, height: 100 });
    const [topRed, topGreen] = await pixel(file, 25, 20);
    expect(topRed).toBeGreaterThan(150);
    expect(topGreen).toBeLessThan(80);
    expect((await pixel(file, 25, 80))[1]).toBeGreaterThan(230);
  });

  test("converts HEIC through the injected converter", async () => {
    const header = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), Buffer.alloc(12)]);
    const heicToJpeg = vi.fn(async () => new Uint8Array(await solid(30, 20).jpeg().toBuffer()));
    expect(await prepareFile(header, { heicToJpeg })).toMatchObject({ width: 30, height: 20 });
    expect(heicToJpeg).toHaveBeenCalledTimes(1);
  });

  test("decodes a real HEIC file", async () => {
    const file = await image(await fixture("two-colours.heic"));
    expect(file).toMatchObject({ mediaType: "image/jpeg", width: 96, height: 64 });
    expect((await pixel(file, 20, 32))[1]).toBeLessThan(80);
    expect((await pixel(file, 76, 32))[1]).toBeGreaterThan(230);
  });
});

describe("PDF", () => {
  test("passes a 5-page PDF through unchanged", async () => {
    const bytes = await pdf(5);
    expect(await prepareFile(bytes)).toEqual({
      kind: "pdf",
      pages: 5,
      base64: Buffer.from(bytes).toString("base64"),
    });
  });

  test("rejects 6 pages", async () => expect(await rejection(await pdf(6))).toBe("pdf_too_long"));

  test.each(["encrypted.pdf", "encrypted-aes256.pdf"])(
    "rejects a password-protected PDF (%s)",
    async (name) => expect(await rejection(await fixture(name))).toBe("pdf_encrypted"),
  );
});

describe("small files that unpack into something huge", () => {
  /** A PDF whose only page hides in a compressed list of objects. */
  function packedPdf({ filler = 0, type = "/ObjStm", filter = "/FlateDecode", size = 5 }) {
    const objects = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R>>"];
    let offset = 0;
    const index = objects.map((text, i) => {
      const entry = `${i + 1} ${offset}`;
      offset += text.length + 1;
      return entry;
    });
    const head = `${index.join(" ")} `;
    let packed = deflateSync(Buffer.from(`${head}${objects.join(" ")} ${"1 ".repeat(filler)}`));
    if (filter.startsWith("[")) packed = deflateSync(packed);
    const xref = deflateSync(Buffer.alloc(20));
    return Buffer.concat([
      Buffer.from(`%PDF-1.5\n4 0 obj\n<</Type${type}/N 3/First ${head.length}/Filter${filter}/Length ${packed.length}>>\nstream\n`),
      packed,
      Buffer.from(`\nendstream\nendobj\n5 0 obj\n<</Type/XRef/Size ${size}/W[1 2 1]/Root 1 0 R/Filter/FlateDecode/Length ${xref.length}>>\nstream\n`),
      xref,
      Buffer.from("\nendstream\nendobj\nstartxref\n0\n%%EOF"),
    ]);
  }

  test("an ordinary compressed PDF is fine", async () => {
    expect(await prepareFile(packedPdf({}))).toMatchObject({ kind: "pdf", pages: 1 });
  });

  test.each([
    ["one big list", { filler: 4_000_000 }],
    ["a name written in code", { filler: 4_000_000, type: "/Obj#53tm" }],
    ["compressed twice", { filler: 4_000_000, filter: "[/FlateDecode/FlateDecode]" }],
    ["a table of a billion objects", { size: 1_000_000_000 }],
  ])("a PDF with %s is refused before it is unpacked", async (_name, change) => {
    const bytes = packedPdf(change);
    expect(bytes.length).toBeLessThan(100_000);
    const before = Date.now();
    expect(await rejection(bytes)).toBe("unreadable_file");
    expect(Date.now() - before).toBeLessThan(1000);
  });

  test("a picture of more than 80 megapixels is too large", async () => {
    const png = (width: number, height: number) =>
      sharp({ create: { width, height, channels: 3, background: RED } }).png().toBuffer();
    expect(await rejection(await png(10_000, 8_001))).toBe("too_large");
  });
});

describe("rejections", () => {
  test("size limit is exactly 10 MB", async () => {
    const jpeg = await solid(20, 20).jpeg().toBuffer();
    const padded = (size: number) => Buffer.concat([jpeg, Buffer.alloc(size - jpeg.length)]);
    expect(await rejection(padded(MAX_BYTES + 1))).toBe("too_large");
    expect(await image(padded(MAX_BYTES))).toMatchObject({ width: 20, height: 20 });
  });

  test("broken files are unreadable, not a crash", async () => {
    const jpeg = await noisyJpeg();
    expect(await rejection(Buffer.from("%PDF-1.7 this is not really a pdf"))).toBe("unreadable_file");
    expect(await rejection(jpeg.subarray(0, 100))).toBe("unreadable_file");
    expect(await rejection(jpeg.subarray(0, jpeg.length / 2))).toBe("unreadable_file");
    expect(await rejection((await fixture("two-colours.heic")).subarray(0, 300))).toBe("unreadable_file");
  });

  test("other types are unsupported", async () => {
    expect(await rejection(Buffer.from("GIF89a..........."))).toBe("unsupported_type");
    expect(await rejection(Buffer.from("กาแฟ 65"))).toBe("unsupported_type");
    expect(await rejection(new Uint8Array())).toBe("unsupported_type");
  });
});
