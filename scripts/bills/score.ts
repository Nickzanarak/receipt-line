import { costUsd } from "@/bill/pricing";
import type { ReadResult } from "@/bill/read-bill";
import type { Group, Label, Truth } from "./label";

/** The first round must finish before LINE's reply window gets tight. */
const MAX_P95_MS = 40_000;
const MIN_ACCURACY = 0.95;

export interface Tally {
  right: number;
  of: number;
}

export interface Score extends Record<keyof Truth, Tally> {
  bills: number;
  /** Bills read as bills, and everything else turned away for the right reason. */
  outcome: Tally;
  totalByGroup: Partial<Record<Group, Tally>>;
  /** The worst mistake: a wrong amount that looks fine to the customer. */
  wrongTotalNoWarning: string[];
  /** Everything right, but the customer is asked to check anyway. */
  needlessWarnings: string[];
  /** Wrong outcome: not read, or saved although it should have been turned away. */
  failed: string[];
  /** PDFs, when the provider takes none. */
  skipped: string[];
  medianMs: number;
  p95Ms: number;
  usdPer100: number;
}

const SCORED: (keyof Truth)[] = [
  "total",
  "docDate",
  "direction",
  "vendorName",
  "vendorTaxId",
  "docNumber",
  "vat",
];
/** Null is a right answer for these. For the others it means "not scored". */
const NULL_COUNTS: (keyof Truth)[] = ["total"];

/** Compares one model's results with the right answers. */
export function scoreRun(labels: Label[], results: Map<string, ReadResult>): Score {
  const tally = (): Tally => ({ right: 0, of: 0 });
  const score: Score = {
    bills: 0,
    outcome: tally(),
    total: tally(),
    docDate: tally(),
    direction: tally(),
    vendorName: tally(),
    vendorTaxId: tally(),
    docNumber: tally(),
    vat: tally(),
    totalByGroup: {},
    wrongTotalNoWarning: [],
    needlessWarnings: [],
    failed: [],
    skipped: [],
    medianMs: 0,
    p95Ms: 0,
    usdPer100: 0,
  };
  const times: number[] = [];
  let usd = 0;

  for (const label of labels) {
    const { file, truth } = label;
    const result = results.get(file);
    if (!result) throw new Error(`No result for ${file}`);
    if (file.endsWith(".pdf") && !result.ok && result.reason === "unsupported_type") {
      score.skipped.push(file);
      continue;
    }

    score.bills++;
    if (result.usage) {
      times.push(result.usage.ms);
      usd += costUsd(result.usage);
    }
    const asExpected = (result.ok ? "bill" : result.reason) === label.expect;
    count(score.outcome, asExpected);
    if (!asExpected) score.failed.push(file);
    if (!truth) continue;

    const bill = result.ok ? result.bill : null;
    const wrong = SCORED.filter((name) => {
      if (truth[name] === null && !NULL_COUNTS.includes(name)) return false;
      const right =
        bill !== null &&
        (name === "vendorName"
          ? plainName(bill.vendorName) === plainName(truth.vendorName)
          : bill[name] === truth[name]);
      count(score[name], right);
      return !right;
    });
    count((score.totalByGroup[label.group] ??= tally()), !wrong.includes("total"));

    if (!bill) continue;
    const flagged = bill.doubts.some(({ field }) => field === "total");
    if (wrong.includes("total") && bill.total !== null && !flagged) {
      score.wrongTotalNoWarning.push(file);
    }
    if (wrong.length === 0 && bill.doubts.length > 0 && !label.warns) {
      score.needlessWarnings.push(file);
    }
  }

  times.sort((a, b) => a - b);
  score.medianMs = percentile(times, 0.5);
  score.p95Ms = percentile(times, 0.95);
  score.usdPer100 = score.bills ? (usd / score.bills) * 100 : 0;
  return score;
}

/** Whether a model is good enough to put in front of customers. */
export function passes({ total, docDate, wrongTotalNoWarning, p95Ms }: Score): boolean {
  return (
    total.right >= total.of * MIN_ACCURACY &&
    docDate.right >= docDate.of * MIN_ACCURACY &&
    wrongTotalNoWarning.length === 0 &&
    p95Ms < MAX_P95_MS
  );
}

function count(tally: Tally, right: boolean): void {
  tally.of++;
  if (right) tally.right++;
}

/** Ignores spacing, and one "ร้าน" because cash bill forms print it before the name. */
function plainName(name: string | null): string | null {
  return name && name.replace(/\s/g, "").replace(/^ร้าน/, "");
}

/** Nearest rank, on a sorted list. */
function percentile(sorted: number[], share: number): number {
  return sorted[Math.ceil(sorted.length * share) - 1] ?? 0;
}
