import Link from "next/link";
import { LeftIcon } from "@/components/icons";

/** The way to the page above this one, named after it. */
export const BackLink = ({ href, children }: { href: string; children: string }) => (
  <Link href={href} className="-ml-1 inline-flex min-h-11 items-center gap-1 text-brand">
    <LeftIcon className="size-5" />
    {children}
  </Link>
);
