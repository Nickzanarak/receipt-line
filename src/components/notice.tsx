import type { ComponentProps } from "react";

/** Something a person should look at, circled in red. */
export function Notice({ className = "", ...rest }: ComponentProps<"div">) {
  return <div className={`circled animate-pop px-5 py-2.5 text-check ${className}`} {...rest} />;
}
