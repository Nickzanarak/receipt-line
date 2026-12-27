import type { NextRequest } from "next/server";
import { z } from "zod";
import { type Begun, limitText, NOT_SAVED, problem, whoAdds } from "@/app/api/uploads/answers";
import { MAX_BYTES, mediaTypeOf } from "@/bill/prepare-file";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { billFileId, billPath } from "@/entries/file-id";
import { billLimits } from "@/entries/limits";
import { keptFile, noteFile } from "@/entries/take-bill";
import { billFiles } from "@/storage/bill-files";

const Upload = z.object({
  /** Made by the page, so that repeating a step does nothing new. */
  id: z.uuid(),
  /** The first bytes, which tell what kind of file it is. */
  head: z.base64().max(200),
  size: z.int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});

/** Begins an upload. The file itself goes from the browser straight to the storage. */
export async function POST(request: NextRequest) {
  const who = await whoAdds(request);
  if (who instanceof Response) return who;
  const read = Upload.safeParse(await request.json().catch(() => null));
  if (!read.success) return problem("กรุณาเปิดหน้านี้ใหม่", { status: 400 });
  const { id, head, size, sha256 } = read.data;
  if (size > MAX_BYTES) return problem(NOT_SAVED.too_large);
  const mediaType = mediaTypeOf(new Uint8Array(Buffer.from(head, "base64")));
  if (!mediaType) return problem(NOT_SAVED.unsupported_type);

  const { businessId } = who;
  const source = { channel: "web", messageId: id } as const;
  const file = { id: billFileId(businessId, source), path: billPath(businessId, source, mediaType), sha256 };
  const limits = await withScope(getDb(), { userId: who.userId }, async (tx) => {
    const kept = await keptFile(tx, file.id);
    if (kept?.sha256 === sha256) return null;
    const limits = await billLimits(tx, businessId);
    if (!limits.reached) await noteFile(tx, businessId, { ...file, mediaType, sizeBytes: size });
    return limits;
  });
  if (limits?.reached) return problem(limitText(limits));
  return Response.json({ uploadTo: await billFiles().uploadLink(file.path), mediaType } satisfies Begun);
}
