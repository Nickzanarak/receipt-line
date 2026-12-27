import { z } from "zod";
import { currentActor } from "@/auth/current";
import { smallPicture } from "@/bill/small-picture";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { fileOf } from "@/entries/entry";
import { billFiles } from "@/storage/bill-files";

const answer = (status: number) =>
  new Response(null, { status, headers: { "cache-control": "private, no-store" } });

/** The picture of an entry, as small as the list shows it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await currentActor();
  if (!actor) return answer(401);
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return answer(404);

  const file = await withScope(getDb(), { userId: actor.userId }, (tx) => fileOf(tx, id.data));
  const bytes = file?.mediaType.startsWith("image/") && (await billFiles().get(file.path));
  const picture = bytes && (await smallPicture(bytes));
  if (!picture) return answer(404);
  return new Response(new Uint8Array(picture), {
    // The picture of a bill never changes, and only this browser keeps it.
    headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=86400, immutable" },
  });
}
