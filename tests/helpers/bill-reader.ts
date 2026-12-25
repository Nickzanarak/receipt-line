import type { PreparedFile } from "@/bill/prepare-file";
import { FIELD_NAMES, type RawBill, type ReadContext } from "@/bill/types";

export const photo: PreparedFile = {
  kind: "image",
  mediaType: "image/jpeg",
  base64: "SlBFRw==",
  width: 100,
  height: 50,
};
export const pdf: PreparedFile = { kind: "pdf", base64: "UERG", pages: 2 };

export const ctx: ReadContext = {
  today: "2026-12-24",
  ownNames: ["สมชาย ใจดี"],
  ownTaxIds: [],
  categories: { expense: ["ค่าอาหาร", "ค่าเดินทาง"], income: ["ขายสินค้า"] },
};

export function sampleRaw(): RawBill {
  const absent = Object.fromEntries(
    FIELD_NAMES.map((name) => [name, { text: null, clarity: "absent" }]),
  ) as RawBill["fields"];
  return {
    isFinancial: true,
    documentCount: 1,
    kind: "receipt",
    handwritten: false,
    fields: { ...absent, total: { text: "1,284.00", clarity: "clear" } },
    currency: "THB",
    description: "อาหารกลางวัน",
    category: "ค่าอาหาร",
  };
}

interface SentRequest {
  url: string;
  headers: Headers;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}

/** A fetch that answers from a list and records what the SDK really sent. */
export function scriptedFetch(...replies: { status?: number; body: unknown }[]) {
  const sent: SentRequest[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    sent.push({
      url: String(input),
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body)),
    });
    const reply = replies[sent.length - 1];
    if (!reply) throw new Error(`unexpected request number ${sent.length}`);
    return Response.json(reply.body, { status: reply.status ?? 200 });
  };
  return { fetch, sent };
}

/** A fetch that never answers and only ends when the SDK gives up. */
export const silentFetch: typeof globalThis.fetch = (_input, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
  });

/** A response body that breaks off after the first bytes. */
export function cutOff(): ReadableStream<Uint8Array> {
  let started = false;
  return new ReadableStream({
    pull(controller) {
      if (started) return controller.error(new TypeError("terminated"));
      started = true;
      controller.enqueue(new TextEncoder().encode('{"id":'));
    },
  });
}
