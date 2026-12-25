import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { readBill } from "@/bill/read-bill";
import { createBillReader } from "@/bill/readers";
import type { BillReader, RawBill } from "@/bill/types";
import type { Label } from "./label";
import { estimateUsd, runAll } from "./run-model";
import { SAMPLE_CONTEXT } from "./sample-bills";
import { passes, scoreRun, type Score, type Tally } from "./score";

const BILLS = path.resolve("private/sample-bills");
const REPORTS = path.resolve("private/reports");
const CANDIDATES = "gpt-6-luna,glm-4.6v-flashx,claude-haiku-5-5,gemini-3.5-flash-lite";
const BAHT_PER_USD = 33;

/** Measures how well each AI reads the sample bills. Spends money only with --yes. */
async function main() {
  const { values: options } = parseArgs({
    options: {
      models: { type: "string", default: CANDIDATES },
      set: { type: "string", default: "tune" },
      effort: { type: "string", default: "none" },
      limit: { type: "string" },
      yes: { type: "boolean", default: false },
    },
  });
  if (!["tune", "holdout", "all"].includes(options.set)) {
    throw new Error("--set ต้องเป็น tune, holdout หรือ all");
  }
  const labels = (await readLabels())
    .filter(({ set }) => options.set === "all" || set === options.set)
    .slice(0, options.limit ? Number(options.limit) : undefined);

  const ready: { model: string; reader: BillReader }[] = [];
  for (const model of options.models.split(",")) {
    try {
      const env = { ...process.env, BILL_EFFORT: options.effort };
      ready.push({ model, reader: createBillReader({ env, model }) });
      console.log(`${model}: ${labels.length} ใบ ประมาณ ${baht(estimateUsd(model, labels.length))}`);
    } catch (error) {
      console.log(`${model}: ข้าม (${(error as Error).message})`);
    }
  }
  if (ready.length === 0) {
    console.log("\nยังไม่มีรหัส API ใน .env.local จึงยังวัดไม่ได้");
    return;
  }
  if (!options.yes) {
    console.log("\nยังไม่ได้เรียก AI และยังไม่เสียเงิน ใส่ --yes ต่อท้ายคำสั่งเพื่อเริ่มวัดจริง");
    return;
  }

  await mkdir(REPORTS, { recursive: true });
  const startedAt = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
  for (const { model, reader } of ready) {
    const copied = new Map<string, RawBill>();
    const results = await runAll(labels, async (file) =>
      readBill(await readFile(path.join(BILLS, file)), SAMPLE_CONTEXT, {
        async read(prepared, ctx) {
          const answer = await reader.read(prepared, ctx);
          copied.set(file, answer.raw);
          return answer;
        },
      }),
    );
    const score = scoreRun(labels, results);
    const report = path.join(REPORTS, `${startedAt}-${model}-${options.set}.json`);
    const bills = labels.map((label) => ({
      label,
      copied: copied.get(label.file),
      result: results.get(label.file),
    }));
    await writeFile(report, JSON.stringify({ model, options, score, bills }, null, 2));
    print(model, score);
    console.log(`  รายละเอียด: ${report}`);
  }
}

async function readLabels(): Promise<Label[]> {
  const text = await readFile(path.join(BILLS, "labels.json"), "utf8").catch(() => {
    throw new Error("ยังไม่มีบิลจำลอง ให้รัน npm run bills:samples ก่อน");
  });
  return JSON.parse(text) as Label[];
}

function print(model: string, score: Score): void {
  const list = (files: string[]) => (files.length ? files.join(", ") : "ไม่มี");
  console.log(`
${model}: ${passes(score) ? "ผ่านเกณฑ์" : "ไม่ผ่านเกณฑ์"}
  ยอดเงินถูก ${share(score.total)}  วันที่ถูก ${share(score.docDate)}  รับ/จ่ายถูก ${share(score.direction)}
  ชื่อร้านถูก ${share(score.vendorName)}  เลขภาษีถูก ${share(score.vendorTaxId)}  เลขที่เอกสารถูก ${share(score.docNumber)}  VAT ถูก ${share(score.vat)}
  แยกตามชนิด: ${Object.entries(score.totalByGroup)
    .map(([group, tally]) => `${group} ${share(tally)}`)
    .join(", ")}
  ยอดผิดแต่ไม่เตือน: ${list(score.wrongTotalNoWarning)}
  ถูกหมดแต่ยังเตือน: ${list(score.needlessWarnings)}
  อ่านไม่สำเร็จหรือแยกประเภทผิด: ${list(score.failed)}
  ไม่ได้วัด (ไม่รับ PDF): ${list(score.skipped)}
  เวลา: กลาง ${seconds(score.medianMs)} ช้าสุด 5% ${seconds(score.p95Ms)}  ค่าใช้จ่ายต่อ 100 ใบ: ${baht(score.usdPer100)}`);
}

const share = ({ right, of }: Tally) => `${right}/${of}`;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} วินาที`;
const baht = (usd: number) => `${(usd * BAHT_PER_USD).toFixed(2)} บาท`;

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
