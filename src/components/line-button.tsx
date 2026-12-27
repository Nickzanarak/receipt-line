import { webLogin } from "@/auth/inside-line";

// A plain link: a <Link> would fetch the address ahead of the click.
export function LineButton({ next = null, children }: { next?: string | null; children: string }) {
  return (
    <a
      href={webLogin(next)}
      className="mt-6 block rounded-control bg-[#06C755] px-4 py-3 text-center font-semibold text-white"
    >
      {children}
    </a>
  );
}
