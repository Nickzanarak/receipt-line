import Link from "next/link";
import { Suspense } from "react";
import { requireActor } from "@/auth/current";

// The overview of the month comes in task 5 of part D.
export default function AppPage() {
  return (
    <div className="max-w-md rounded-card bg-card px-5 py-7">
      <Suspense fallback={<p role="status">กำลังโหลด…</p>}>
        <Welcome />
      </Suspense>
      <Link
        href="/app/entries"
        className="mt-6 block rounded-control bg-brand px-4 py-3 text-center font-semibold text-white"
      >
        ดูรายการทั้งหมด
      </Link>
      <form action="/api/auth/logout" method="post" className="mt-4">
        <button type="submit" className="min-h-11 underline">
          ออกจากระบบ
        </button>
      </form>
    </div>
  );
}

const Welcome = async () => (
  <h1 className="text-2xl font-bold break-words">{(await requireActor()).businessName}</h1>
);
