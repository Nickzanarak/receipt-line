import { z } from "zod";
import { currentActor } from "@/auth/current";
import { prepareFile } from "@/bill/prepare-file";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { fileOf } from "@/entries/entry";
import { billFiles } from "@/storage/bill-files";

const SECONDS = 5 * 60;
const NOT_KEPT = { "cache-control": "private, no-store" };
const answer = (status: number, headers: Record<string, string> = {}) =>
  new Response(null, { status, headers: { ...NOT_KEPT, ...headers } });

/** The bill of an entry, to look at in the browser. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await currentActor();
  if (!actor) return answer(401);
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return answer(404);
  const file = await withScope(getDb(), { userId: actor.userId }, (tx) => fileOf(tx, id.data));
  if (!file) return answer(404);
  if (file.mediaType !== "image/heic") {
    return answer(307, { location: await billFiles().link(file.path, SECONDS) });
  }

  // Most browsers cannot show the photos of an iPhone.
  const bytes = await billFiles().get(file.path);
  const picture = bytes && (await prepareFile(bytes).catch(() => null));
  if (picture?.kind !== "image") return answer(404);
  return new Response(Buffer.from(picture.base64, "base64"), {
    headers: { ...NOT_KEPT, "content-type": picture.mediaType },
  });
}
