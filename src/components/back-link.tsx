import Link from "next/link";
import { LeftIcon } from "@/components/icons";
import { BACK } from "@/components/turn";

/** The way to the page above this one, named after it. */
export const BackLink = ({ href, children }: { href: string; children: string }) => (
  <Link href={href} transitionTypes={BACK} className="group -ml-1 inline-flex min-h-11 items-center gap-1 text-brand">
    <LeftIcon className="size-5 transition-[translate] group-hover:-translate-x-1" />
    {children}
  </Link>
);
