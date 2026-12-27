import type { NextRequest } from "next/server";
import { z } from "zod";
import { CUT_OFF, type Finished, limitText, NOT_SAVED, problem, uploaded, whoAdds } from "@/app/api/uploads/answers";
import type { ReadBill } from "@/bill/read-bill";
import { readerFrom } from "@/chat/run";
import { getDb } from "@/db/client";
import { takeBill } from "@/entries/take-bill";
import { billFiles } from "@/storage/bill-files";

/** Reading a bill may take the AI most of a minute. */
export const maxDuration = 120;

let readBill: ReadBill | null = null;

/** Makes an entry of a file that has been uploaded. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await whoAdds(request);
  if (who instanceof Response) return who;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return problem("กรุณาเปิดหน้านี้ใหม่", { status: 400 });

  readBill ??= readerFrom(process.env);
  const taken = await takeBill(
    { db: getDb(), files: billFiles(), readBill },
    who,
    { channel: "web", messageId: id.data, at: Date.now() },
    // It is in our storage, or it never came.
    async () => "not_found",
    // Somebody waits in front of the page, and whoever starts many uploads at once has the same limits.
    { lastTry: true, limitKept: true },
  );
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
