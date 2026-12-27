"use client";

import { useActionState } from "react";
import { type PartState, preparePart } from "@/app/app/settings/everything/actions";
import { DownloadReady, startDownload } from "@/components/download-ready";

export function PartButton({ part, children }: { part: number; children: string }) {
  const [{ address }, submit, pending] = useActionState(async (): Promise<PartState> => {
    const next = await preparePart(part);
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
      {address && !pending && <DownloadReady what="ไฟล์" address={address} />}
    </form>
  );
}
