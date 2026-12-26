import type { StorageClient } from "@supabase/storage-js";
import { BUCKET } from "../../src/storage/bill-files";

const LIMITS = {
  // Nobody can open a file by its address alone.
  public: false,
  fileSizeLimit: 10 * 1024 * 1024,
  allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"],
};

/** Makes the place for pictures of bills, or corrects its settings. */
export async function openBucket(storage: StorageClient): Promise<void> {
  const { error: missing } = await storage.getBucket(BUCKET);
  const { error } = missing
    ? await storage.createBucket(BUCKET, LIMITS)
    : await storage.updateBucket(BUCKET, LIMITS);
  if (error) throw new Error(`เตรียมที่เก็บรูปบิลไม่ได้ (${error.message}) ตรวจค่า SUPABASE_SECRET_KEY`);
}
