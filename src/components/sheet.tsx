import type { ReactNode } from "react";

/** A page with one thing on it, such as the login. */
export function Sheet({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-md px-3 py-8 sm:py-14">
      <div className="rounded-card bg-card px-5 py-7">{children}</div>
    </main>
  );
}
