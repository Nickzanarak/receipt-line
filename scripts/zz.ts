import { readFileSync } from "node:fs";
import { checkBill } from "@/bill/check-bill";
import { SAMPLE_CONTEXT, sampleBills } from "./bills/sample-bills";
import { scoreRun } from "./bills/score";
type Row = { label: { file: string }; copied?: Parameters<typeof checkBill>[0]; result: { ok: boolean } };
const rows: Row[] = JSON.parse(readFileSync(process.argv[2], "utf8")).bills;
const labels = sampleBills().map((b) => b.label).filter((l) => rows.some((r) => r.label.file === l.file));
const s = scoreRun(labels, new Map(rows.map((r) => [r.label.file, (r.result.ok ? { ...r.result, bill: checkBill(r.copied!, SAMPLE_CONTEXT) } : r.result) as never])));
console.log("names", s.vendorName, "direction", s.direction, "total", s.total, "needless", s.needlessWarnings);
