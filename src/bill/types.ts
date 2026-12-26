import { z } from "zod";
import type { IsoDate } from "@/lib/thai-date";
import type { PreparedFile } from "@/bill/prepare-file";

export const FIELD_NAMES = [
  "docDate",
  "vendorName",
  "vendorTaxId",
  "branch",
  "docNumber",
  "subtotal",
  "discount",
  "vat",
  "wht",
  "otherCharges",
  "untaxed",
  "total",
  "slipRef",
  "payerName",
  "payeeName",
] as const;
export type FieldName = (typeof FIELD_NAMES)[number];

const field = z.object({
  text: z.string().nullable(),
  clarity: z.enum(["clear", "unclear", "absent"]),
});

/** What the AI must answer: text exactly as printed, nothing calculated. */
export const RawBillSchema = z.object({
  isFinancial: z.boolean(),
  documentCount: z.number().int().min(0).max(99),
  kind: z.enum([
    "receipt",
    "tax_invoice",
    "short_tax_invoice",
    "transfer_slip",
    "cash_bill",
    "invoice",
    "credit_note",
    "other",
  ]),
  handwritten: z.boolean(),
  fields: z.object({
    docDate: field,
    vendorName: field,
    vendorTaxId: field,
    branch: field,
    docNumber: field,
    subtotal: field,
    discount: field,
    vat: field,
    wht: field,
    otherCharges: field,
    untaxed: field,
    total: field,
    slipRef: field,
    payerName: field,
    payeeName: field,
  } satisfies Record<FieldName, typeof field>),
  currency: z.string(),
  description: z.string(),
  category: z.string(),
});

export type RawBill = z.infer<typeof RawBillSchema>;
export type DocKind = RawBill["kind"];
export type Clarity = z.infer<typeof field>["clarity"];

export interface ReadContext {
  today: IsoDate;
  /** Names of the business and its owner. Used by our checks, never sent to the AI. */
  ownNames: string[];
  /** Their tax IDs, 13 digits each. Used and kept back in the same way. */
  ownTaxIds: string[];
  categories: { expense: string[]; income: string[] };
}

export interface Usage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  ms: number;
}

/** How hard the AI thinks before answering. "none" is as little as the model allows. */
export type Effort = "none" | "low" | "medium" | "high";

/** One question to an AI whose answer must fit a schema. */
export interface Question<T> {
  system: string;
  text: string;
  file?: PreparedFile;
  schema: z.ZodType<T>;
  /** A name for the schema, for providers that want one. */
  name: string;
}

/** Throws BillReadError when the AI gives no usable answer. */
export type AskAi = <T>(question: Question<T>) => Promise<{ answer: T; usage: Usage }>;

export interface BillReader {
  /** Throws BillReadError when the AI gives no usable answer. */
  read(file: PreparedFile, ctx: ReadContext): Promise<{ raw: RawBill; usage: Usage }>;
}

export type ReadErrorCode =
  | "refusal"
  | "schema"
  | "truncated"
  | "timeout"
  /** Out of reach, overloaded or not set up well. Worth another try later. */
  | "api"
  /** The provider will not take this bill. */
  | "rejected"
  | "unsupported_file";

/** Safe to log: carries no text from the bill or from the provider's answer. */
export class BillReadError extends Error {
  readonly code: ReadErrorCode;
  /** Tokens already paid for, or null when nothing was sent. */
  readonly usage: Usage | null;

  constructor(model: string, code: ReadErrorCode, usage: Usage | null, detail?: string) {
    super(`${model}: ${code}${detail ? ` (${detail})` : ""}`);
    this.name = "BillReadError";
    this.code = code;
    this.usage = usage;
  }
}
