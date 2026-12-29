import sharp from "sharp";
import { mediaTypeOf, prepareFile } from "@/bill/prepare-file";

/** Large enough for the wall of bills on the overview. The list shows the same picture smaller. */
const SIZE = { width: 320, height: 400 };
const MAX_PIXELS = 80_000_000;

/** The middle of a bill as a small JPEG. Null when the picture cannot be read. */
export async function smallPicture(bytes: Uint8Array): Promise<Uint8Array | null> {
  try {
    let picture = bytes;
    if (mediaTypeOf(bytes) === "image/heic") {
      picture = Buffer.from((await prepareFile(bytes)).base64, "base64");
    }
    return await sharp(picture, { limitInputPixels: MAX_PIXELS })
      .autoOrient()
      .resize({ ...SIZE, fit: "cover" })
      .flatten({ background: "white" })
      .jpeg({ quality: 70 })
      .toBuffer();
  } catch {
    return null;
  }
}
