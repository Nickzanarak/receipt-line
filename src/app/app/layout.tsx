import { type ReactNode, Suspense } from "react";
import { whyNot } from "@/app/app/may-not-add";
import { Nav, NavLinks } from "@/app/app/nav";
import { NewPolicies } from "@/app/app/new-policies";
import { KeepButton } from "@/app/app/settings/close/close-forms";
import { currentActor } from "@/auth/current";
import { Notice } from "@/components/notice";

/** The frame of the web app: the bar at the bottom on phones, at the side on computers. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="lg:flex">
      <header className="fixed inset-x-0 bottom-0 z-10 bg-card pb-[env(safe-area-inset-bottom)] lg:sticky lg:top-0 lg:h-dvh lg:w-52 lg:shrink-0 lg:rounded-r-3xl">
        <p className="hidden px-5 pt-6 pb-4 text-lg font-bold break-words text-brand lg:block">
          <Suspense>
            <BusinessName />
          </Suspense>
        </p>
        <nav aria-label="เมนูหลัก">
          <Suspense fallback={<NavLinks path="" />}>
            <Nav />
          </Suspense>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl min-w-0 flex-1 px-3 pt-4 pb-24 lg:px-7 lg:pt-6 lg:pb-10">
        <Suspense>
          <MayNotAdd />
        </Suspense>
        <Suspense>
          <NewPolicies />
        </Suspense>
        {children}
      </main>
    </div>
  );
}

// These do not send anybody to the login. The page does, as it knows the way back.
const BusinessName = async () => (await currentActor())?.businessName;

async function MayNotAdd() {
  const actor = await currentActor();
  const reason = actor && whyNot(actor, "ยังเปิดดูและดาวน์โหลดข้อมูลได้ แต่เพิ่มรายการไม่ได้");
  if (!reason) return null;
  return (
    <Notice role="alert" className="mb-4">
      {reason}
      {actor.closesOn ? (
        <KeepButton />
      ) : (
        <a href="/contact" className="ml-1 font-semibold underline">
          ติดต่อเรา
        </a>
      )}
    </Notice>
  );
}
