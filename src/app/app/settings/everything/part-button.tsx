"use client";

import { useActionState } from "react";
import { type PartState, preparePart } from "@/app/app/settings/everything/actions";
import { DownloadReady, startDownload } from "@/components/download-ready";
import { Problem } from "@/components/form";
import { reach } from "@/components/reach";

export function PartButton({ part, children }: { part: number; children: string }) {
  const [{ address, problem }, submit, pending] = useActionState(async (): Promise<PartState> => {
    const next: PartState = await reach(preparePart(part), {});
    if (next.address) startDownload(next.address);
    return next;
  }, {});
  return (
    <form action={submit}>
      <button
        type="submit"
        disabled={pending}
        className="min-h-12 w-full rounded-control bg-brand px-4 font-semibold text-white disabled:opacity-60"
      >
        {pending ? "กำลังเตรียมไฟล์…" : children}
      </button>
      <Problem>{problem}</Problem>
      {address && !pending && <DownloadReady what="ไฟล์" address={address} />}
    </form>
  );
}
