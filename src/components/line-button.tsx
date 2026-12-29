import { webLogin } from "@/auth/inside-line";

// A plain link: a <Link> would fetch the address ahead of the click.
export function LineButton({ next = null, children }: { next?: string | null; children: string }) {
  return (
    <a
      href={webLogin(next)}
      className="btn btn-main mt-6"
    >
      {children}
    </a>
  );
}
