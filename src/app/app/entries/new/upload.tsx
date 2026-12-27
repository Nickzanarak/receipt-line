"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Finished, UploadedEntry } from "@/app/api/uploads/answers";
import { keepBoth } from "@/app/app/entries/new/actions";
import { sendFile, type Step } from "@/app/app/entries/new/send-file";

const MOST_FILES = 10;
const AT_ONCE = 2;

interface Item {
  id: string;
  file: File;
  state: { step: "waiting" } | Step | { step: "done"; result: Finished; kept?: boolean };
}
const isRunning = ({ state }: Item) => state.step !== "done";

/** Sends bills, two at a time, and shows what became of each. */
export function Upload() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [problem, setProblem] = useState("");
  const queue = useRef<Item[]>([]);
  const lanes = useRef(0);
  const running = items.some(isRunning);

  useEffect(() => {
    if (!running) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, [running]);

  const show = (id: string, state: Item["state"]) =>
    setItems((all) => all.map((item) => (item.id === id ? { ...item, state } : item)));

  async function work() {
    if (lanes.current >= AT_ONCE) return;
    lanes.current++;
    for (let item = queue.current.shift(); item; item = queue.current.shift()) {
      const { id, file } = item;
      const result = await sendFile(id, file, (step) => show(id, step));
      show(id, { step: "done", result });
      // So that the list has it, also when somebody goes back to it.
      if ("entry" in result) router.refresh();
    }
    lanes.current--;
  }

  function send(added: Item[]) {
    queue.current.push(...added);
    for (let lane = 0; lane < AT_ONCE; lane++) void work();
  }

  function choose(files: File[]) {
    const isTooMany = files.length > MOST_FILES;
    setProblem(isTooMany ? `เลือกได้ครั้งละไม่เกิน ${MOST_FILES} ไฟล์ จึงยังไม่ได้ส่ง` : "");
    if (isTooMany) return;
    const added = files.map((file): Item => ({ id: crypto.randomUUID(), file, state: { step: "waiting" } }));
    setItems((all) => [...added, ...all]);
    send(added);
  }

  function retry(item: Item) {
    show(item.id, { step: "waiting" });
    send([item]);
  }

  async function keep(item: Item, entryId: string) {
    const { state } = item;
    if (state.step === "done" && (await keepBoth(entryId).catch(() => false))) {
      show(item.id, { ...state, kept: true });
      router.refresh();
    }
  }

  return (
    <>
      <label className="flex min-h-14 cursor-pointer items-center justify-center rounded-control bg-brand px-4 text-lg font-semibold text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-income">
        เลือกรูปหรือไฟล์
        <input
          type="file"
          multiple
          // Without "capture", which would leave phones with the camera only.
          accept="image/*,application/pdf"
          className="sr-only"
          onChange={({ target }) => {
            choose([...(target.files ?? [])]);
            // The same file can be chosen again.
            target.value = "";
          }}
        />
      </label>
      {problem && (
        <p role="alert" className="mt-2 text-problem">
          {problem}
        </p>
      )}
      {items.length > 0 && (
        <ul aria-label="ไฟล์ที่ส่ง" className="mt-4 divide-y divide-line border-t border-line">
          {items.map((item) => (
            <li key={item.id} className="py-3">
              <Line item={item} onRetry={() => retry(item)} onKeep={(entryId) => void keep(item, entryId)} />
            </li>
          ))}
        </ul>
      )}
      {running && <p className="mt-2 text-sm text-quiet">อย่าเพิ่งปิดหน้านี้จนกว่าจะเสร็จ</p>}
    </>
  );
}

const ACTION = "min-h-11 shrink-0 font-semibold text-brand underline";

function Line({ item, onRetry, onKeep }: { item: Item; onRetry: () => void; onKeep: (entryId: string) => void }) {
  const { file, state } = item;
  if (state.step !== "done") {
    const percent = state.step === "sending" ? state.percent : state.step === "reading" ? 100 : 0;
    const words = { waiting: "รอส่ง", sending: `กำลังส่ง ${percent}%`, reading: "กำลังอ่านบิล…" }[state.step];
    return (
      <>
        <p className="flex justify-between gap-3">
          <span className="min-w-0 truncate">{file.name}</span>
          <span className="shrink-0 text-quiet tabular-nums">{words}</span>
        </p>
        <progress value={percent} max={100} aria-label={file.name} className="mt-1 h-1.5 w-full accent-brand" />
      </>
    );
  }
  const { result, kept } = state;
  if ("problem" in result) {
    return (
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate">{file.name}</p>
          <p role="alert" className="text-sm text-problem">
            {result.problem}
          </p>
        </div>
        {result.again && (
          <button type="button" onClick={onRetry} className={ACTION}>
            ลองอีกครั้ง
          </button>
        )}
      </div>
    );
  }
  const { entry, duplicateOf } = result;
  if (!duplicateOf || kept) return <EntryLink entry={entry} words="บันทึกแล้ว" />;
  return (
    <>
      <EntryLink entry={duplicateOf} words="บันทึกไว้แล้ว จึงไม่ได้บันทึกซ้ำ" />
      <button type="button" onClick={() => onKeep(entry.id)} className={ACTION}>
        บันทึกเพิ่มอีกรายการ
      </button>
    </>
  );
}

const EntryLink = ({ entry, words }: { entry: UploadedEntry; words: string }) => (
  <Link href={`/app/entries/${entry.id}`} className="flex min-h-11 items-center justify-between gap-3">
    <span className="min-w-0">
      <span className="block truncate font-semibold underline">{entry.title}</span>
      <span className={`block text-sm ${entry.check ? "font-semibold text-check" : "text-quiet"}`}>
        {words}
        {entry.check && ` ช่วยดู: ${entry.check}`}
      </span>
    </span>
    <span
      className={`shrink-0 font-bold tabular-nums ${entry.direction === "income" ? "text-income" : "text-expense"}`}
    >
      {entry.amount === null ? "ใส่ยอด" : `${entry.direction === "income" ? "+" : "−"}${entry.amount}`}
    </span>
  </Link>
);
