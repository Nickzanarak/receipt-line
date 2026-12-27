import type { ComponentProps } from "react";

/** Something a person should look at. Shaped like a message in a chat. */
export function Notice({ className = "", ...rest }: ComponentProps<"div">) {
  return (
    <div
      className={`rounded-card rounded-bl-md bg-check-paper px-4 py-3 text-check ${className}`}
      {...rest}
    />
  );
}
