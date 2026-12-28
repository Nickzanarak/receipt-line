import { after, type NextRequest } from "next/server";
import { z } from "zod";
import { CUT_OFF, type Finished, limitText, NOT_SAVED, problem, uploaded, whoAdds } from "@/app/api/uploads/answers";
import type { ReadBill } from "@/bill/read-bill";
import { alertNow, readerFrom } from "@/chat/run";
import { getDb } from "@/db/client";
import { type Tx, withScope } from "@/db/scope";
import { claimFile, releaseFile } from "@/entries/claim-file";
import { billFileId } from "@/entries/file-id";
import { type Taken, takeBill } from "@/entries/take-bill";
import { logError } from "@/lib/log";
import { billFiles } from "@/storage/bill-files";

const WAIT = {
  busy: "กำลังอ่านบิลใบนี้อยู่ รอสักครู่แล้วลองอีกครั้ง",
  full: "ใกล้ครบจำนวนที่อ่านได้แล้ว รอให้อ่านใบอื่นเสร็จก่อน แล้วลองอีกครั้ง",
};

/** Reading a bill may take the AI most of a minute. */
export const maxDuration = 120;

let readBill: ReadBill | null = null;

/** Makes an entry of a file that has been uploaded. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await whoAdds(request);
  if (who instanceof Response) return who;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return problem("กรุณาเปิดหน้านี้ใหม่", { status: 400 });

  const { userId, businessId } = who;
  const message = { channel: "web", messageId: id.data, at: Date.now() } as const;
  const fileId = billFileId(businessId, message);
  const asThem = <T>(run: (tx: Tx) => Promise<T>) => withScope(getDb(), { userId }, run);
  // After a lost connection people try again while the first request is still at work.
  const claim = await asThem((tx) => claimFile(tx, businessId, fileId));
  if (claim !== "ours") return problem(WAIT[claim], { again: true });

  readBill ??= readerFrom(process.env);
  let taken: Taken;
  try {
    taken = await takeBill(
      { db: getDb(), files: billFiles(), readBill },
      who,
      message,
      // It is in our storage, or it never came.
      async () => "not_found",
      // Somebody waits in front of the page, and whoever starts many uploads at once has the same limits.
      { lastTry: true, limitKept: true },
    );
  } finally {
    after(alertNow);
    // It ends by itself too, so this does not hide what went wrong before.
    await asThem((tx) => releaseFile(tx, businessId, fileId)).catch((error) => logError("a file stays claimed", error));
  }
  switch (taken.kind) {
    case "saved": {
      const { entry, duplicateOf } = taken;
      return Response.json({
        entry: uploaded(entry),
        duplicateOf: duplicateOf && uploaded(duplicateOf),
      } satisfies Finished);
    }
    case "refused":
      return problem(NOT_SAVED[taken.why]);
    case "limit":
      return problem(limitText(taken.limits));
    default:
      return problem(CUT_OFF, { again: true });
  }
}
